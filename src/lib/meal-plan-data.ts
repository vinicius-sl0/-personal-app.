import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { MEAL_IMAGES_BUCKET, type Meal, type MealItem, type MealPlanStatus } from "@/lib/nutrition";

type Supa = Awaited<ReturnType<typeof createClient>>;

export type MealPlanSummary = {
  id: string;
  title: string;
  status: MealPlanStatus;
  activated_at: string | null;
  ended_at: string | null;
  created_at: string;
};

export type MealPlanFull = MealPlanSummary & { student_id: string; notes: string | null; meals: Meal[] };

const PLAN_COLS = "id, title, status, activated_at, ended_at, created_at";

// Lista do aluno (a RLS esconde rascunhos do próprio aluno).
export async function listMealPlans(supabase: Supa, studentId: string) {
  const { data, error } = await supabase.from("meal_plans").select(PLAN_COLS).eq("student_id", studentId).order("created_at", { ascending: false });
  return { plans: (data ?? []) as MealPlanSummary[], error: error?.message ?? null };
}

// Planejamento completo, com refeições, alimentos e links temporários (1 h) das imagens.
export async function loadMealPlan(supabase: Supa, planId: string): Promise<{ plan: MealPlanFull | null; error: string | null }> {
  const { data: plan, error } = await supabase.from("meal_plans").select(`${PLAN_COLS}, student_id, notes`).eq("id", planId).maybeSingle();
  if (error) return { plan: null, error: error.message };
  if (!plan) return { plan: null, error: null };

  const { data: meals, error: mealsError } = await supabase
    .from("meal_plan_meals")
    .select("id, weekday, meal_type, time_of_day, name, notes, image_path, position, meal_plan_items(id, food_id, name, quantity_g, portion, kcal, protein_g, carb_g, fat_g, position)")
    .eq("plan_id", planId);
  if (mealsError) return { plan: null, error: mealsError.message };

  const rows = (meals ?? []).map((m) => {
    const { meal_plan_items, ...rest } = m;
    return { ...rest, items: [...(meal_plan_items as MealItem[])].sort((a, b) => a.position - b.position) } as Meal;
  });

  const paths = rows.map((m) => m.image_path).filter((p): p is string => !!p);
  if (paths.length) {
    const { data: signed } = await supabase.storage.from(MEAL_IMAGES_BUCKET).createSignedUrls(paths, 60 * 60);
    const byPath = new Map((signed ?? []).filter((s) => s.path && s.signedUrl).map((s) => [s.path!, s.signedUrl]));
    for (const m of rows) m.image_url = m.image_path ? (byPath.get(m.image_path) ?? null) : null;
  }

  return { plan: { ...(plan as MealPlanSummary & { student_id: string; notes: string | null }), meals: rows }, error: null };
}
