import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { localDate } from "@/lib/attendance";
import { estimateCalories, formatKcal, formatMinutes } from "@/lib/calories";
import { loadExerciseKcal } from "@/lib/volume-data";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type SessionSummary = { name: string; dateLabel: string; stats: { label: string; value: string }[] };

const int = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

// Resumo de UM treino concluído, já formatado (tela de fim de treino e foto). Só entra o que existe de
// verdade: sem kcal/min cadastrado não há calorias, sem carga anotada não há volume.
// A RLS decide: o aluno só encontra as próprias sessões.
export async function loadSessionSummary(
  supabase: Supabase,
  sessionId: string,
): Promise<{ summary: SessionSummary | null; error: string | null }> {
  const { data: s, error } = await supabase
    .from("workout_sessions")
    .select("id, workout_name_snapshot, started_at, finished_at, status, set_logs(exercise_id, exercise_name_snapshot, reps_done, load_kg, completed)")
    .eq("id", sessionId)
    .maybeSingle();
  if (error) return { summary: null, error: error.message };
  if (!s || s.status !== "concluida") return { summary: null, error: null };

  const logs = s.set_logs.filter((l) => l.completed);
  const { kcal } = await loadExerciseKcal(supabase, logs.map((l) => l.exercise_id).filter((x): x is string => !!x));
  const [calories] = estimateCalories(
    [s],
    logs.map((l) => ({ session_id: s.id, exercise_id: l.exercise_id, exercise_name: l.exercise_name_snapshot })),
    kcal,
  ).sessions;
  const volume = logs.reduce((n, l) => n + (l.reps_done ?? 0) * Number(l.load_kg ?? 0), 0);

  const stats: SessionSummary["stats"] = [];
  if (calories.durationMin !== null) stats.push({ label: "Duração", value: formatMinutes(calories.durationMin) });
  if (calories.kcal > 0) stats.push({ label: "Calorias", value: formatKcal(calories.kcal) });
  if (logs.length) stats.push({ label: "Séries", value: int.format(logs.length) });
  if (volume > 0) stats.push({ label: "Carga total", value: `${int.format(volume)} kg` });

  const dateLabel = new Date(`${localDate(s.started_at)}T12:00:00Z`).toLocaleDateString("pt-BR", {
    timeZone: "UTC",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  return { summary: { name: s.workout_name_snapshot, dateLabel, stats }, error: null };
}
