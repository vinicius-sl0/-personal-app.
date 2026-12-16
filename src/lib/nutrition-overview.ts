import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { weekStartOf } from "@/lib/feedback";
import { addDaysIso, dailyTotals, dayStartIso, hydrationStats, todayIso, type DayTotal, type HydrationStats } from "@/lib/hydration";
import type { MealPlanStatus } from "@/lib/nutrition";

type Supa = Awaited<ReturnType<typeof createClient>>;

// Nutrição, etapa 3: visão geral do Personal (todos os alunos ativos de uma vez).
// Usa o cliente da pessoa logada: a RLS decide (o Personal só enxerga os próprios alunos).

const HISTORY_DAYS = 56; // 8 semanas
export const LOW_RATIO = 0.7; // média dos últimos 7 dias abaixo de 70% da meta = consumo baixo
export const NO_LOG_DAYS = 3; // sem registrar água há 3 dias ou mais = pedir atenção

export type HydrationLevel = "ok" | "atencao" | "baixo" | "sem_meta" | "sem_dados";

export type StudentNutritionRow = {
  id: string;
  name: string;
  plan: { id: string; title: string; status: MealPlanStatus } | null; // publicado; senão, o rascunho mais recente
  goalMl: number | null;
  todayMl: number;
  week: HydrationStats; // últimos 7 dias completos (sem hoje), só a partir do início do aluno
  daysSinceLog: number | null; // null = nunca registrou (no período)
  level: HydrationLevel;
  series: DayTotal[]; // dias desde o início do aluno (até 56), hoje no fim
};

export type WeekPoint = { start: string; rate: number | null; avgMl: number; studentDays: number };

export type NutritionOverview = {
  today: string;
  rows: StudentNutritionRow[];
  weeks: WeekPoint[]; // 8 semanas, mais antiga primeiro
  error: string | null;
};

function levelOf(goal: number | null, week: HydrationStats): HydrationLevel {
  if (week.days === 0) return "sem_dados";
  if (!goal) return "sem_meta";
  if (week.average >= goal * 0.9) return "ok";
  if (week.average >= goal * LOW_RATIO) return "atencao";
  return "baixo";
}

export async function loadNutritionOverview(supabase: Supa): Promise<NutritionOverview> {
  const today = todayIso();
  const from = dayStartIso(addDaysIso(today, -(HISTORY_DAYS - 1)));

  const [studentsRes, plansRes, goalsRes] = await Promise.all([
    supabase.from("students").select("id, full_name, start_date").eq("status", "ativo").order("full_name"),
    supabase.from("meal_plans").select("id, student_id, title, status, updated_at").in("status", ["ativo", "rascunho"]).order("updated_at", { ascending: false }),
    supabase.from("hydration_goals").select("student_id, goal_ml"),
  ]);
  let error = studentsRes.error?.message ?? plansRes.error?.message ?? goalsRes.error?.message ?? null;

  // registros de água de todos os alunos (paginado: no máximo 1000 linhas por consulta)
  const logs: { student_id: string; amount_ml: number; logged_at: string }[] = [];
  for (let page = 0; page < 50; page++) {
    const { data, error: e } = await supabase
      .from("water_logs")
      .select("student_id, amount_ml, logged_at")
      .gte("logged_at", from)
      .order("logged_at", { ascending: false })
      .range(page * 1000, page * 1000 + 999);
    if (e) {
      error = e.message;
      break;
    }
    logs.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }

  const goals = new Map((goalsRes.data ?? []).map((g) => [g.student_id, g.goal_ml]));
  const plans = new Map<string, StudentNutritionRow["plan"]>();
  for (const p of plansRes.data ?? []) {
    const cur = plans.get(p.student_id);
    if (!cur || (cur.status !== "ativo" && p.status === "ativo")) plans.set(p.student_id, { id: p.id, title: p.title, status: p.status });
  }
  const logsBy = new Map<string, typeof logs>();
  for (const l of logs) logsBy.set(l.student_id, [...(logsBy.get(l.student_id) ?? []), l]);

  const rows: StudentNutritionRow[] = (studentsRes.data ?? []).map((s) => {
    const goal = goals.get(s.id) ?? null;
    // dias antes do início do aluno não contam (não puxam a média para baixo)
    const series = dailyTotals(logsBy.get(s.id) ?? [], HISTORY_DAYS, today).filter((d) => !s.start_date || d.date >= s.start_date);
    const week = hydrationStats(series.slice(-8), goal, true, today);
    const lastLog = [...series].reverse().find((d) => d.total > 0);
    const daysSinceLog = lastLog ? Math.round((Date.parse(today) - Date.parse(lastLog.date)) / 86_400_000) : null;
    return {
      id: s.id,
      name: s.full_name,
      plan: plans.get(s.id) ?? null,
      goalMl: goal,
      todayMl: series.at(-1)?.date === today ? series.at(-1)!.total : 0,
      week,
      daysSinceLog,
      level: levelOf(goal, week),
      series,
    };
  });

  // Por semana (segunda a domingo), só alunos COM meta: % dos dias-aluno com a meta batida e média de água.
  // A semana atual conta até ontem.
  const weekStarts = Array.from({ length: 8 }, (_, i) => weekStartOf(addDaysIso(today, -7 * (7 - i))));
  const weeks: WeekPoint[] = weekStarts.map((start) => {
    let days = 0;
    let hit = 0;
    let sum = 0;
    for (const r of rows) {
      if (!r.goalMl) continue;
      for (const d of r.series) {
        if (d.date === today || weekStartOf(d.date) !== start) continue;
        days++;
        sum += d.total;
        if (d.total >= r.goalMl) hit++;
      }
    }
    return { start, rate: days ? Math.round((hit / days) * 100) : null, avgMl: days ? Math.round(sum / days) : 0, studentDays: days };
  });

  return { today, rows, weeks, error };
}
