"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { macrosFor, MEAL_IMAGES_BUCKET, MEAL_TYPES, mealImagePrefix, type MealType } from "@/lib/nutrition";

// Orientações de alimentação (só o Personal). Toda escrita passa pelo Zod; a RLS confere de novo no banco.
export type PlanState = { ok?: boolean; error?: string };
type Supa = Awaited<ReturnType<typeof createClient>>;

const uuid = z.string().uuid();
const mealType = z.enum(MEAL_TYPES.map((m) => m.value) as [MealType, ...MealType[]]);
const optText = (max: number) => z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), z.string().trim().max(max).optional());
const optNum = (max: number) =>
  z.preprocess((v) => (typeof v === "string" ? (v.trim() === "" ? undefined : Number(v.replace(",", "."))) : v), z.number().min(0).max(max).optional());
const timeOpt = z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional());

function refresh() {
  revalidatePath("/personal/alunos/[id]/nutricao", "page");
  revalidatePath("/personal/alunos/[id]/nutricao/planos/[planId]", "page");
  revalidatePath("/aluno/nutricao", "layout");
}

async function planOf(supabase: Supa, planId: string) {
  const { data } = await supabase.from("meal_plans").select("id, student_id").eq("id", planId).maybeSingle();
  return data;
}

// Copia refeições e alimentos (sem as imagens: cada refeição tem a sua pasta).
async function copyMeals(supabase: Supa, sourcePlanId: string, targetPlanId: string, weekdays?: { from: number; to: number[] }) {
  let q = supabase
    .from("meal_plan_meals")
    .select("weekday, meal_type, time_of_day, name, notes, position, meal_plan_items(food_id, name, quantity_g, portion, kcal, protein_g, carb_g, fat_g, position)")
    .eq("plan_id", sourcePlanId);
  if (weekdays) q = q.eq("weekday", weekdays.from);
  const { data, error } = await q;
  if (error) return error.message;

  const targets = weekdays ? weekdays.to : null;
  const meals: { id: string; plan_id: string; weekday: number; meal_type: MealType; time_of_day: string | null; name: string | null; notes: string | null; position: number }[] = [];
  const items: Record<string, unknown>[] = [];
  for (const m of data ?? []) {
    for (const wd of targets ?? [m.weekday]) {
      const id = randomUUID();
      meals.push({ id, plan_id: targetPlanId, weekday: wd, meal_type: m.meal_type, time_of_day: m.time_of_day, name: m.name, notes: m.notes, position: m.position });
      for (const i of m.meal_plan_items) items.push({ ...i, id: randomUUID(), meal_id: id });
    }
  }
  if (meals.length) {
    const { error: e1 } = await supabase.from("meal_plan_meals").insert(meals);
    if (e1) return e1.message;
  }
  if (items.length) {
    const { error: e2 } = await supabase.from("meal_plan_items").insert(items as never);
    if (e2) return e2.message;
  }
  return null;
}

// ------------------------------------------------------------------ planejamento
export async function createMealPlan(_prev: PlanState, fd: FormData): Promise<PlanState> {
  const profile = await requireRole("personal");
  const parsed = z
    .object({ student_id: uuid, title: z.string().trim().min(2, "Dê um nome com pelo menos 2 letras.").max(120), copy_from: z.preprocess((v) => v || undefined, uuid.optional()) })
    .safeParse({ student_id: fd.get("student_id"), title: fd.get("title"), copy_from: fd.get("copy_from") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };

  const supabase = await createClient();
  const id = randomUUID();
  const { error } = await supabase.from("meal_plans").insert({ id, student_id: parsed.data.student_id, personal_id: profile.id, title: parsed.data.title });
  if (error) return { error: "Não foi possível criar: " + error.message };
  if (parsed.data.copy_from) {
    const err = await copyMeals(supabase, parsed.data.copy_from, id);
    if (err) return { error: "O planejamento foi criado, mas a cópia das refeições falhou: " + err };
  }
  refresh();
  redirect(`/personal/alunos/${parsed.data.student_id}/nutricao/planos/${id}`);
}

export async function updatePlanInfo(_prev: PlanState, fd: FormData): Promise<PlanState> {
  await requireRole("personal");
  const parsed = z
    .object({ plan_id: uuid, title: z.string().trim().min(2, "Dê um nome com pelo menos 2 letras.").max(120), notes: optText(2000) })
    .safeParse({ plan_id: fd.get("plan_id"), title: fd.get("title"), notes: fd.get("notes") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("meal_plans").update({ title: parsed.data.title, notes: parsed.data.notes ?? null }).eq("id", parsed.data.plan_id).select("id");
  if (error) return { error: "Não foi possível salvar: " + error.message };
  if (!data?.length) return { error: "Planejamento não encontrado." };
  refresh();
  return { ok: true };
}

// Publicar (o anterior vira histórico, regra do banco) ou encerrar.
export async function setPlanStatus(input: unknown): Promise<PlanState> {
  await requireRole("personal");
  const parsed = z.object({ plan_id: uuid, status: z.enum(["ativo", "encerrado"]) }).safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("meal_plans").update({ status: parsed.data.status }).eq("id", parsed.data.plan_id).select("id");
  if (error) return { error: "Não foi possível alterar: " + error.message };
  if (!data?.length) return { error: "Planejamento não encontrado." };
  refresh();
  return { ok: true };
}

export async function deleteMealPlan(input: unknown): Promise<PlanState> {
  await requireRole("personal");
  const parsed = z.object({ plan_id: uuid }).safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };
  const supabase = await createClient();
  const plan = await planOf(supabase, parsed.data.plan_id);
  if (!plan) return { error: "Planejamento não encontrado." };

  // imagens primeiro (o banco apaga as refeições junto, mas não os arquivos)
  const { data: imgs } = await supabase.from("meal_plan_meals").select("image_path").eq("plan_id", plan.id).not("image_path", "is", null);
  const paths = (imgs ?? []).map((m) => m.image_path).filter((p): p is string => !!p);
  if (paths.length) {
    const { error: rmErr } = await supabase.storage.from(MEAL_IMAGES_BUCKET).remove(paths);
    if (rmErr) return { error: "Não foi possível apagar as imagens: " + rmErr.message };
  }
  const { data, error } = await supabase.from("meal_plans").delete().eq("id", plan.id).select("id");
  if (error) return { error: "Não foi possível excluir: " + error.message };
  if (!data?.length) return { error: "Planejamento não encontrado." };
  refresh();
  redirect(`/personal/alunos/${plan.student_id}/nutricao`);
}

// ------------------------------------------------------------------ refeições
const mealFields = { meal_type: mealType, time: timeOpt, name: optText(80), notes: optText(1000) };
const readMeal = (fd: FormData) => ({ meal_type: fd.get("meal_type"), time: fd.get("time"), name: fd.get("name"), notes: fd.get("notes") });

export async function addMeal(_prev: PlanState, fd: FormData): Promise<PlanState> {
  await requireRole("personal");
  const parsed = z.object({ plan_id: uuid, weekday: z.coerce.number().int().min(1).max(7), ...mealFields }).safeParse({ plan_id: fd.get("plan_id"), weekday: fd.get("weekday"), ...readMeal(fd) });
  if (!parsed.success) return { error: "Confira o tipo, o horário (ex.: 12:30) e o tamanho dos textos." };
  const supabase = await createClient();
  const { count } = await supabase.from("meal_plan_meals").select("id", { count: "exact", head: true }).eq("plan_id", parsed.data.plan_id).eq("weekday", parsed.data.weekday);
  const { error } = await supabase.from("meal_plan_meals").insert({
    id: randomUUID(),
    plan_id: parsed.data.plan_id,
    weekday: parsed.data.weekday,
    meal_type: parsed.data.meal_type,
    time_of_day: parsed.data.time ?? null,
    name: parsed.data.name ?? null,
    notes: parsed.data.notes ?? null,
    position: count ?? 0,
  });
  if (error) return { error: "Não foi possível adicionar: " + error.message };
  refresh();
  return { ok: true };
}

export async function updateMeal(_prev: PlanState, fd: FormData): Promise<PlanState> {
  await requireRole("personal");
  const parsed = z.object({ meal_id: uuid, ...mealFields }).safeParse({ meal_id: fd.get("meal_id"), ...readMeal(fd) });
  if (!parsed.success) return { error: "Confira o tipo, o horário (ex.: 12:30) e o tamanho dos textos." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("meal_plan_meals")
    .update({ meal_type: parsed.data.meal_type, time_of_day: parsed.data.time ?? null, name: parsed.data.name ?? null, notes: parsed.data.notes ?? null })
    .eq("id", parsed.data.meal_id)
    .select("id");
  if (error) return { error: "Não foi possível salvar: " + error.message };
  if (!data?.length) return { error: "Refeição não encontrada." };
  refresh();
  return { ok: true };
}

export async function deleteMeal(input: unknown): Promise<PlanState> {
  await requireRole("personal");
  const parsed = z.object({ meal_id: uuid }).safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };
  const supabase = await createClient();
  const { data: meal } = await supabase.from("meal_plan_meals").select("image_path").eq("id", parsed.data.meal_id).maybeSingle();
  if (meal?.image_path) {
    const { error: rmErr } = await supabase.storage.from(MEAL_IMAGES_BUCKET).remove([meal.image_path]);
    if (rmErr) return { error: "Não foi possível apagar a imagem: " + rmErr.message };
  }
  const { data, error } = await supabase.from("meal_plan_meals").delete().eq("id", parsed.data.meal_id).select("id");
  if (error) return { error: "Não foi possível excluir: " + error.message };
  if (!data?.length) return { error: "Refeição não encontrada." };
  refresh();
  return { ok: true };
}

// Copia as refeições de um dia para outros dias (substitui o que havia nesses dias).
export async function copyDay(input: unknown): Promise<PlanState> {
  await requireRole("personal");
  const parsed = z.object({ plan_id: uuid, from: z.number().int().min(1).max(7), to: z.array(z.number().int().min(1).max(7)).min(1).max(6) }).safeParse(input);
  if (!parsed.success) return { error: "Escolha pelo menos um dia." };
  const to = parsed.data.to.filter((d) => d !== parsed.data.from);
  if (!to.length) return { error: "Escolha outro dia." };
  const supabase = await createClient();

  const { data: old } = await supabase.from("meal_plan_meals").select("image_path").eq("plan_id", parsed.data.plan_id).in("weekday", to).not("image_path", "is", null);
  const paths = (old ?? []).map((m) => m.image_path).filter((p): p is string => !!p);
  if (paths.length) await supabase.storage.from(MEAL_IMAGES_BUCKET).remove(paths);
  const { error: delErr } = await supabase.from("meal_plan_meals").delete().eq("plan_id", parsed.data.plan_id).in("weekday", to);
  if (delErr) return { error: "Não foi possível substituir os dias: " + delErr.message };

  const err = await copyMeals(supabase, parsed.data.plan_id, parsed.data.plan_id, { from: parsed.data.from, to });
  if (err) return { error: "Não foi possível copiar: " + err };
  refresh();
  return { ok: true };
}

// ------------------------------------------------------------------ alimentos da refeição
export async function addItem(_prev: PlanState, fd: FormData): Promise<PlanState> {
  await requireRole("personal");
  const supabase = await createClient();
  const base = z.object({ meal_id: uuid, portion: optText(60) }).safeParse({ meal_id: fd.get("meal_id"), portion: fd.get("portion") });
  if (!base.success) return { error: "A medida caseira pode ter até 60 caracteres." };
  const { count } = await supabase.from("meal_plan_items").select("id", { count: "exact", head: true }).eq("meal_id", base.data.meal_id);
  const common = { id: randomUUID(), meal_id: base.data.meal_id, portion: base.data.portion ?? null, position: count ?? 0 };

  if (fd.get("mode") === "food") {
    const p = z.object({ food_id: uuid, grams: optNum(5000) }).safeParse({ food_id: fd.get("food_id"), grams: fd.get("grams") });
    if (!p.success || !p.data.grams) return { error: "Escolha o alimento e a quantidade em gramas (até 5000 g)." };
    const { data: food } = await supabase.from("foods").select("name, kcal, protein_g, carb_g, fat_g").eq("id", p.data.food_id).maybeSingle();
    if (!food) return { error: "Alimento não encontrado na sua tabela." };
    const m = macrosFor(food, p.data.grams);
    const { error } = await supabase.from("meal_plan_items").insert({ ...common, food_id: p.data.food_id, name: food.name, quantity_g: p.data.grams, ...m });
    if (error) return { error: "Não foi possível adicionar: " + error.message };
  } else {
    const p = z
      .object({ name: z.string().trim().min(1, "Escreva o nome do alimento.").max(80), grams: optNum(5000), kcal: optNum(10000), protein_g: optNum(1000), carb_g: optNum(1000), fat_g: optNum(1000) })
      .safeParse({ name: fd.get("name"), grams: fd.get("grams"), kcal: fd.get("kcal"), protein_g: fd.get("protein_g"), carb_g: fd.get("carb_g"), fat_g: fd.get("fat_g") });
    if (!p.success) return { error: p.error.issues[0]?.message ?? "Confira os números." };
    if (!p.data.grams && !base.data.portion) return { error: "Informe a quantidade em gramas ou a medida caseira." };
    const { error } = await supabase.from("meal_plan_items").insert({
      ...common,
      food_id: null,
      name: p.data.name,
      quantity_g: p.data.grams || null,
      kcal: p.data.kcal ?? null,
      protein_g: p.data.kcal !== undefined ? (p.data.protein_g ?? 0) : null,
      carb_g: p.data.kcal !== undefined ? (p.data.carb_g ?? 0) : null,
      fat_g: p.data.kcal !== undefined ? (p.data.fat_g ?? 0) : null,
    });
    if (error) return { error: "Não foi possível adicionar: " + error.message };
  }
  refresh();
  return { ok: true };
}

export async function deleteItem(input: unknown): Promise<PlanState> {
  await requireRole("personal");
  const parsed = z.object({ item_id: uuid }).safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("meal_plan_items").delete().eq("id", parsed.data.item_id).select("id");
  if (error) return { error: "Não foi possível remover: " + error.message };
  if (!data?.length) return { error: "Item não encontrado." };
  refresh();
  return { ok: true };
}

// ------------------------------------------------------------------ imagem da refeição
export async function saveMealImage(input: unknown): Promise<PlanState> {
  await requireRole("personal");
  const parsed = z.object({ meal_id: uuid, path: z.string().max(300) }).safeParse(input);
  if (!parsed.success) return { error: "Dados da imagem inválidos." };
  const supabase = await createClient();
  const { data: meal } = await supabase.from("meal_plan_meals").select("id, plan_id, image_path").eq("id", parsed.data.meal_id).maybeSingle();
  if (!meal) return { error: "Refeição não encontrada." };
  const plan = await planOf(supabase, meal.plan_id);
  if (!plan || !parsed.data.path.startsWith(mealImagePrefix(plan.student_id, plan.id, meal.id))) return { error: "Caminho de arquivo inválido." };

  const { error } = await supabase.from("meal_plan_meals").update({ image_path: parsed.data.path }).eq("id", meal.id);
  if (error) return { error: "Não foi possível salvar a imagem: " + error.message };
  if (meal.image_path && meal.image_path !== parsed.data.path) await supabase.storage.from(MEAL_IMAGES_BUCKET).remove([meal.image_path]);
  refresh();
  return { ok: true };
}

export async function removeMealImage(input: unknown): Promise<PlanState> {
  await requireRole("personal");
  const parsed = z.object({ meal_id: uuid }).safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };
  const supabase = await createClient();
  const { data: meal } = await supabase.from("meal_plan_meals").select("image_path").eq("id", parsed.data.meal_id).maybeSingle();
  if (!meal?.image_path) return { error: "Esta refeição não tem imagem." };
  const { error: rmErr } = await supabase.storage.from(MEAL_IMAGES_BUCKET).remove([meal.image_path]);
  if (rmErr) return { error: "Não foi possível apagar a imagem: " + rmErr.message };
  const { error } = await supabase.from("meal_plan_meals").update({ image_path: null }).eq("id", parsed.data.meal_id);
  if (error) return { error: "Não foi possível salvar: " + error.message };
  refresh();
  return { ok: true };
}
