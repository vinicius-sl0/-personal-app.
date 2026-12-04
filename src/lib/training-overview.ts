import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { todayIso } from "@/lib/assessment";
import { buildAttendance, localDate, type AttendanceDay, type AttendanceSummary, type SessionRow } from "@/lib/attendance";
import { currentWeekStart, shiftWeek } from "@/lib/feedback";
import { estimateCalories, type CalorieLog } from "@/lib/calories";
import { loadExerciseKcal } from "@/lib/volume-data";

// PAINEL DE TREINOS (Início do aluno e perfil do aluno no Personal). Tudo vem de dados REAIS:
// check-in/check-out (workout_sessions), séries registradas (set_logs) e kcal/min dos exercícios.
// Usa o cliente da pessoa logada → a RLS decide o que ela pode ver (aluno: só o próprio).

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type WeekTotals = { done: number; minutes: number; kcal: number; volumeKg: number; sets: number };
export type DayBar = AttendanceDay & { minutes: number };
export type RecentSession = {
  id: string;
  date: string;
  name: string;
  status: SessionRow["status"];
  minutes: number | null;
  sets: number;
  volumeKg: number;
  kcal: number | null; // null = sem check-out ou sem kcal/min
};
export type LoadProgress = { key: string; name: string; best: number; previous: number | null; lastDate: string };
export type WorkoutFrequency = { name: string; count: number };

export type TrainingOverview = {
  week: WeekTotals;
  prevWeek: WeekTotals;
  summary: AttendanceSummary;
  days: DayBar[];
  recent: RecentSession[];
  loads: LoadProgress[];
  split: WorkoutFrequency[]; // treinos concluídos nos últimos 30 dias, por treino
  error: string | null;
};

const PAGE = 1000;
const daysAgo = (n: number) => {
  const d = new Date(`${todayIso()}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};
const startOf = (date: string) => `${date}T00:00:00-03:00`;

type LogRow = {
  session_id: string;
  exercise_id: string | null;
  exercise_name_snapshot: string;
  reps_done: number | null;
  load_kg: number | null;
  workout_sessions: { started_at: string };
};

async function loadLogs(supabase: Supabase, studentId: string, from: string, onlyWithLoad: boolean) {
  const rows: LogRow[] = [];
  for (let offset = 0; ; offset += PAGE) {
    let q = supabase
      .from("set_logs")
      .select("id, session_id, exercise_id, exercise_name_snapshot, reps_done, load_kg, workout_sessions!inner(student_id, started_at)")
      .eq("completed", true)
      .eq("workout_sessions.student_id", studentId)
      .gte("workout_sessions.started_at", from)
      .order("id")
      .range(offset, offset + PAGE - 1);
    if (onlyWithLoad) q = q.gt("load_kg", 0);
    const { data, error } = await q;
    if (error) return { rows, error: error.message };
    for (const r of data) rows.push({ ...r, load_kg: r.load_kg === null ? null : Number(r.load_kg) });
    if (data.length < PAGE) break;
  }
  return { rows, error: null };
}

const minutesOf = (s: { status: string; started_at: string; finished_at: string | null }) =>
  s.status === "concluida" && s.finished_at
    ? Math.max(0, (Date.parse(s.finished_at) - Date.parse(s.started_at)) / 60000)
    : null;

export async function loadTrainingOverview(
  supabase: Supabase,
  student: { id: string; training_days: number[]; start_date: string | null },
): Promise<TrainingOverview> {
  const weekStart = currentWeekStart();
  const prevStart = shiftWeek(weekStart, -1);
  const from = startOf(prevStart < daysAgo(30) ? prevStart : daysAgo(30));
  const loadFrom = startOf(daysAgo(180));

  const [sessionsRes, logsRes, loadRes] = await Promise.all([
    supabase
      .from("workout_sessions")
      .select("id, workout_name_snapshot, started_at, finished_at, status")
      .eq("student_id", student.id)
      .gte("started_at", from)
      .order("started_at", { ascending: false }),
    loadLogs(supabase, student.id, from, false),
    loadLogs(supabase, student.id, loadFrom, true),
  ]);
  const sessions = (sessionsRes.data ?? []) as SessionRow[];
  const logs = logsRes.rows;
  const { kcal: kcalMap, error: kcalError } = await loadExerciseKcal(
    supabase,
    logs.map((l) => l.exercise_id).filter((x): x is string => !!x),
  );

  const calorieLogs: CalorieLog[] = logs.map((l) => ({ session_id: l.session_id, exercise_id: l.exercise_id, exercise_name: l.exercise_name_snapshot }));
  const calories = estimateCalories(sessions, calorieLogs, kcalMap);
  const kcalBySession = new Map(calories.sessions.map((s) => [s.id, s]));

  // séries e volume (kg = reps × carga) por sessão
  const perSession = new Map<string, { sets: number; volumeKg: number }>();
  for (const l of logs) {
    const v = perSession.get(l.session_id) ?? { sets: 0, volumeKg: 0 };
    v.sets += 1;
    if (l.reps_done !== null && l.load_kg !== null) v.volumeKg += l.reps_done * l.load_kg;
    perSession.set(l.session_id, v);
  }

  const totalsFor = (start: string): WeekTotals => {
    const end = shiftWeek(start, 1);
    const t: WeekTotals = { done: 0, minutes: 0, kcal: 0, volumeKg: 0, sets: 0 };
    for (const s of sessions) {
      const d = localDate(s.started_at);
      if (d < start || d >= end) continue;
      const ps = perSession.get(s.id);
      t.sets += ps?.sets ?? 0;
      t.volumeKg += ps?.volumeKg ?? 0;
      if (s.status === "concluida") t.done += 1;
      t.minutes += minutesOf(s) ?? 0;
      t.kcal += kcalBySession.get(s.id)?.kcal ?? 0;
    }
    return t;
  };

  const { days, summary } = buildAttendance(weekStart, sessions, student.training_days, undefined, student.start_date ?? undefined);
  const bars: DayBar[] = days.map((d) => ({ ...d, minutes: d.sessions.reduce((n, s) => n + (minutesOf(s) ?? 0), 0) }));

  const recent: RecentSession[] = sessions
    .filter((s) => s.status !== "abandonada")
    .slice(0, 6)
    .map((s) => {
      const c = kcalBySession.get(s.id);
      const ps = perSession.get(s.id);
      return {
        id: s.id,
        date: localDate(s.started_at),
        name: s.workout_name_snapshot,
        status: s.status,
        minutes: minutesOf(s),
        sets: ps?.sets ?? 0,
        volumeKg: ps?.volumeKg ?? 0,
        kcal: c && c.durationMin !== null && c.kcal > 0 ? c.kcal : null,
      };
    });

  // Evolução de carga: maior carga dos últimos 30 dias × maior carga de 31 a 180 dias atrás.
  const cut = daysAgo(30);
  const byExercise = new Map<string, LoadProgress>();
  for (const l of loadRes.rows) {
    if (l.load_kg === null) continue;
    const key = l.exercise_id ?? `nome:${l.exercise_name_snapshot}`;
    const date = localDate(l.workout_sessions.started_at);
    const e = byExercise.get(key) ?? { key, name: l.exercise_name_snapshot, best: 0, previous: null, lastDate: "" };
    if (date >= cut) {
      e.best = Math.max(e.best, l.load_kg);
      if (date > e.lastDate) {
        e.lastDate = date;
        e.name = l.exercise_name_snapshot;
      }
    } else e.previous = Math.max(e.previous ?? 0, l.load_kg);
    byExercise.set(key, e);
  }
  const loads = [...byExercise.values()]
    .filter((e) => e.best > 0)
    .sort((a, b) => b.lastDate.localeCompare(a.lastDate) || b.best - a.best)
    .slice(0, 6);

  const splitMap = new Map<string, number>();
  for (const s of sessions) {
    if (s.status === "concluida" && localDate(s.started_at) >= cut) splitMap.set(s.workout_name_snapshot, (splitMap.get(s.workout_name_snapshot) ?? 0) + 1);
  }
  const split = [...splitMap.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);

  return {
    week: totalsFor(weekStart),
    prevWeek: totalsFor(prevStart),
    summary,
    days: bars,
    recent,
    loads,
    split,
    error: sessionsRes.error?.message ?? logsRes.error ?? loadRes.error ?? kcalError,
  };
}

// Medidas mostradas na "Evolução do corpo", nesta ordem (só as que já foram medidas).
const BODY_KEYS = [["weight_kg"], ["body_fat_pct"], ["muscle_mass_kg", "lean_mass_kg"], ["circ_waist", "circ_abdomen"]];
export function pickBodySeries<T extends { metric: { key: string } }>(series: T[]): T[] {
  return BODY_KEYS.map((keys) => keys.map((k) => series.find((s) => s.metric.key === k)).find(Boolean)).filter((s): s is T => !!s);
}
