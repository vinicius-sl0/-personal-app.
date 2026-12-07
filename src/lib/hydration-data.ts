import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { addDaysIso, dailyTotals, dayStartIso, todayIso, type DayTotal, type WaterLog } from "@/lib/hydration";

type Supa = Awaited<ReturnType<typeof createClient>>;

export type HydrationData = {
  goalMl: number | null;
  today: string;
  todayTotal: number;
  todayLogs: WaterLog[]; // mais recentes primeiro
  series: DayTotal[]; // últimos `days` dias, com hoje no fim
  error: string | null;
};

// Usa o cliente da pessoa logada: a RLS decide (aluno vê só os próprios; Personal, os dos alunos dele).
export async function loadHydration(supabase: Supa, studentId: string, days = 30): Promise<HydrationData> {
  const today = todayIso();
  const from = dayStartIso(addDaysIso(today, -(days - 1)));

  const goalRes = await supabase.from("hydration_goals").select("goal_ml").eq("student_id", studentId).maybeSingle();

  // paginado: o Supabase devolve no máximo 1000 linhas por consulta
  const logs: WaterLog[] = [];
  let error = goalRes.error?.message ?? null;
  for (let page = 0; page < 20; page++) {
    const { data, error: e } = await supabase
      .from("water_logs")
      .select("id, amount_ml, logged_at")
      .eq("student_id", studentId)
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

  const series = dailyTotals(logs, days, today);
  const todayStart = new Date(dayStartIso(today)).getTime();
  const todayLogs = logs.filter((l) => new Date(l.logged_at).getTime() >= todayStart);

  return {
    goalMl: goalRes.data?.goal_ml ?? null,
    today,
    todayTotal: series[series.length - 1]?.total ?? 0,
    todayLogs,
    series,
    error,
  };
}
