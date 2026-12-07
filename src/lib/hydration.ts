// Hidratação (Nutrição, etapa 1). Cálculos puros, usados no servidor e no navegador.
// Fuso fixo do Brasil (sem horário de verão desde 2019): o dia vai de 00:00 a 23:59 de Brasília.
// O "zerar" do dia é natural: cada dia soma só os registros dele; o histórico continua guardado.

import { localDate } from "@/lib/attendance";
import { todayIso } from "@/lib/assessment";

export const QUICK_AMOUNTS = [200, 300, 500] as const;
export const MIN_ML = 10;
export const MAX_ML = 3000; // por registro (mesmo limite do banco)
export const GOAL_MIN_ML = 500;
export const GOAL_MAX_ML = 10000;
export const DEFAULT_REMINDER_MESSAGE = "Está na hora de se hidratar! Não esqueça de beber água.";

export type WaterLog = { id: string; amount_ml: number; logged_at: string };
export type DayTotal = { date: string; total: number };

export function addDaysIso(iso: string, days: number) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// Início do dia (00:00 de Brasília) em formato que o banco entende.
export function dayStartIso(date: string) {
  return `${date}T00:00:00-03:00`;
}

export { todayIso };

// "2.350 ml" / "2,4 L"
export function formatMl(ml: number) {
  return `${Math.round(ml).toLocaleString("pt-BR")} ml`;
}
export function formatLiters(ml: number) {
  return `${(ml / 1000).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 2 })} L`;
}

export function percentOf(total: number, goal: number | null) {
  if (!goal || goal <= 0) return null;
  return Math.round((total / goal) * 100);
}

// Soma por dia dos últimos `days` dias (inclui hoje e dias sem registro, com 0).
export function dailyTotals(logs: Pick<WaterLog, "amount_ml" | "logged_at">[], days: number, today = todayIso()): DayTotal[] {
  const sums = new Map<string, number>();
  for (const l of logs) {
    const d = localDate(l.logged_at);
    sums.set(d, (sums.get(d) ?? 0) + l.amount_ml);
  }
  return Array.from({ length: days }, (_, i) => {
    const date = addDaysIso(today, i - days + 1);
    return { date, total: sums.get(date) ?? 0 };
  });
}

export type HydrationStats = {
  days: number; // dias considerados
  loggedDays: number; // dias com algum registro
  average: number; // média por dia (todos os dias do período, inclusive sem registro)
  goalDays: number | null; // dias em que bateu a meta (null = sem meta)
  goalRate: number | null; // % dos dias com a meta batida
};

// Estatística de um período. `excludeToday`: o dia de hoje ainda não acabou e puxaria a média para baixo.
export function hydrationStats(series: DayTotal[], goal: number | null, excludeToday = true, today = todayIso()): HydrationStats {
  const list = excludeToday ? series.filter((d) => d.date !== today) : series;
  const days = list.length;
  const sum = list.reduce((a, d) => a + d.total, 0);
  const goalDays = goal ? list.filter((d) => d.total >= goal).length : null;
  return {
    days,
    loggedDays: list.filter((d) => d.total > 0).length,
    average: days ? Math.round(sum / days) : 0,
    goalDays,
    goalRate: goal && days ? Math.round(((goalDays ?? 0) / days) * 100) : null,
  };
}

// "dom., 06/12"
export function shortDay(date: string) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("pt-BR", { timeZone: "UTC", weekday: "short", day: "2-digit", month: "2-digit" });
}
export function weekdayLetter(date: string) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("pt-BR", { timeZone: "UTC", weekday: "short" }).replace(".", "");
}
