import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { weekRange } from "@/lib/attendance";
import { currentWeekStart } from "@/lib/feedback";
import { progressOf, type GoalProgress, type GoalRow } from "@/lib/goals";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export const GOAL_COLUMNS =
  "id, kind, title, exercise_id, metric_id, start_value, target_value, current_value, unit, due_date, active, created_at";

const num = (v: number | string | null) => (v === null ? null : Number(v));

// Metas do aluno com o progresso calculado a partir dos dados reais.
// Usa o cliente da pessoa logada: a RLS decide (aluno só vê as próprias; Personal, as dos seus alunos).
export async function loadGoals(
  supabase: Supabase,
  studentId: string,
  { activeOnly = false } = {},
): Promise<{ goals: GoalProgress[]; error: string | null }> {
  let q = supabase.from("student_goals").select(GOAL_COLUMNS).eq("student_id", studentId).order("active", { ascending: false }).order("created_at");
  if (activeOnly) q = q.eq("active", true);
  const { data, error } = await q;
  if (error) return { goals: [], error: error.message };

  const rows: GoalRow[] = data.map((g) => ({
    ...g,
    start_value: num(g.start_value),
    target_value: Number(g.target_value),
    current_value: num(g.current_value),
  }));

  // Frequência: treinos concluídos na semana atual
  let weekDone = 0;
  if (rows.some((g) => g.kind === "frequencia")) {
    const r = weekRange(currentWeekStart());
    const { count } = await supabase
      .from("workout_sessions")
      .select("id", { count: "exact", head: true })
      .eq("student_id", studentId)
      .eq("status", "concluida")
      .gte("started_at", r.from)
      .lte("started_at", r.to);
    weekDone = count ?? 0;
  }

  // Carga: maior carga registrada em cada exercício das metas
  const exerciseIds = [...new Set(rows.filter((g) => g.kind === "carga" && g.exercise_id).map((g) => g.exercise_id!))];
  const bestLoad = new Map<string, number>();
  await Promise.all(
    exerciseIds.map(async (id) => {
      const { data: best } = await supabase
        .from("set_logs")
        .select("load_kg, workout_sessions!inner(student_id)")
        .eq("workout_sessions.student_id", studentId)
        .eq("exercise_id", id)
        .eq("completed", true)
        .gt("load_kg", 0)
        .order("load_kg", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (best?.load_kg != null) bestLoad.set(id, Number(best.load_kg));
    }),
  );

  // Medida: série de cada medida das metas (primeiro e último valor) + unidade/casas decimais
  const metricIds = [...new Set(rows.filter((g) => g.kind === "medida" && g.metric_id).map((g) => g.metric_id!))];
  const series = new Map<string, { first: number; last: number }>();
  const metrics = new Map<string, { label: string; unit: string | null; decimals: number }>();
  if (metricIds.length) {
    const [{ data: pts }, { data: ms }] = await Promise.all([
      supabase
        .from("v_student_metric_series")
        .select("metric_id, assessed_at, value_numeric")
        .eq("student_id", studentId)
        .in("metric_id", metricIds)
        .order("assessed_at"),
      supabase.from("assessment_metrics").select("id, label, unit, decimals").in("id", metricIds),
    ]);
    for (const p of pts ?? []) {
      if (!p.metric_id || p.value_numeric === null) continue;
      const v = Number(p.value_numeric);
      const s = series.get(p.metric_id);
      series.set(p.metric_id, { first: s?.first ?? v, last: v });
    }
    for (const m of ms ?? []) metrics.set(m.id, { label: m.label, unit: m.unit, decimals: m.decimals });
  }

  const goals: GoalProgress[] = rows.map((g) => {
    let current: number | null = null;
    let start: number | null = null;
    let unitLabel = g.unit ?? "";
    let decimals = 1;
    let sourceLabel = "";
    let missing: string | undefined;

    if (g.kind === "frequencia") {
      current = weekDone;
      unitLabel = "treinos";
      decimals = 0;
      sourceLabel = "nesta semana";
    } else if (g.kind === "carga") {
      if (!g.exercise_id) missing = "O exercício desta meta foi excluído.";
      current = g.exercise_id ? (bestLoad.get(g.exercise_id) ?? null) : null;
      start = g.start_value;
      unitLabel = "kg";
      sourceLabel = "maior carga registrada";
    } else if (g.kind === "medida") {
      if (!g.metric_id) missing = "A medida desta meta foi excluída.";
      const s = g.metric_id ? series.get(g.metric_id) : undefined;
      const m = g.metric_id ? metrics.get(g.metric_id) : undefined;
      current = s?.last ?? null;
      start = g.start_value ?? s?.first ?? null;
      unitLabel = m?.unit ?? "";
      decimals = m?.decimals ?? 1;
      sourceLabel = "última avaliação";
    } else {
      current = g.current_value;
      start = g.start_value;
      sourceLabel = "atualizado pelo Personal";
    }

    const pct = progressOf(current, g.target_value, start);
    return { ...g, current, start, pct, done: current !== null && pct >= 100, unitLabel, decimals, sourceLabel, missing };
  });

  return { goals, error: null };
}
