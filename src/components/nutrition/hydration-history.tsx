"use client";

import { CalendarDays, LineChart } from "lucide-react";
import { weekStartOf } from "@/lib/feedback";
import { formatLiters, formatMl, hydrationStats, percentOf, shortDay, weekdayLetter, type DayTotal } from "@/lib/hydration";
import { Card, CardHeader } from "@/components/ui/card";
import { Scoreboard } from "@/components/ui/scoreboard";
import ColumnChart from "@/components/charts/column-chart";

// Histórico de hidratação (aluno e Personal veem o mesmo): placar dos últimos 30 dias, últimos 7 dias,
// gráfico de evolução diário com a linha da meta e resumo por semana.
export default function HydrationHistory({ series, goal }: { series: DayTotal[]; goal: number | null }) {
  const last30 = series.slice(-30);
  const last7 = series.slice(-7);
  const stats = hydrationStats(last30, goal);
  const today = series[series.length - 1]?.date;

  // semanas (segunda a domingo), mais recente primeiro; a semana atual conta só até ontem na média
  const weeks = new Map<string, DayTotal[]>();
  for (const d of series) {
    const w = weekStartOf(d.date);
    weeks.set(w, [...(weeks.get(w) ?? []), d]);
  }
  const weekRows = [...weeks.entries()]
    .map(([start, days]) => ({ start, days, stats: hydrationStats(days, goal) }))
    .filter((w) => w.stats.days > 0)
    .reverse()
    .slice(0, 6);

  const max = Math.max(goal ?? 0, ...last7.map((d) => d.total), 1);

  return (
    <div className="space-y-4">
      <Scoreboard
        label="Resumo dos últimos 30 dias"
        items={[
          { label: "Média por dia", value: formatLiters(stats.average), sub: "últimos 30 dias, sem contar hoje" },
          {
            label: "Dias com a meta batida",
            value: stats.goalRate === null ? "—" : `${stats.goalRate}%`,
            sub: stats.goalDays === null ? "sem meta definida" : `${stats.goalDays} de ${stats.days} dias`,
          },
          { label: "Dias com registro", value: String(stats.loggedDays), sub: `de ${stats.days} dias` },
        ]}
      />

      <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
        <Card className="flex flex-col">
          <CardHeader icon={<CalendarDays className="size-4" />} title="Últimos 7 dias" description={goal ? `Meta: ${formatMl(goal)} por dia` : "Sem meta definida"} />
          <ol className="grid min-h-44 flex-1 grid-cols-7 items-end gap-2 sm:gap-3" aria-label="Água por dia nos últimos 7 dias">
            {last7.map((d) => {
              const pct = percentOf(d.total, goal);
              const hit = goal !== null && d.total >= goal;
              const label = `${shortDay(d.date)}: ${formatMl(d.total)}${pct !== null ? ` (${pct}% da meta)` : ""}`;
              return (
                <li key={d.date} className="flex h-full flex-col items-center justify-end gap-1.5">
                  <span className="h-3.5 text-[10px] leading-none tabular-nums text-muted">{d.total > 0 ? (d.total / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) : ""}</span>
                  <div className="relative flex w-full flex-1 items-end justify-center">
                    {goal && (
                      <span aria-hidden className="absolute inset-x-0 border-t border-dashed border-[var(--chart-2)]" style={{ bottom: `${(goal / max) * 100}%` }} />
                    )}
                    <span
                      title={label}
                      aria-label={label}
                      className={`absolute bottom-0 w-full max-w-9 origin-bottom rounded-md motion-safe:animate-grow ${
                        d.total === 0 ? "bg-subtle-strong" : hit ? "bg-brand" : "bg-brand/45"
                      }`}
                      style={{ height: d.total === 0 ? "6%" : `${Math.max(8, (d.total / max) * 100)}%` }}
                    />
                  </div>
                  <span className={`text-[11px] capitalize ${d.date === today ? "font-semibold text-brand-ink" : "text-muted"}`}>{weekdayLetter(d.date)}</span>
                </li>
              );
            })}
          </ol>
          <ul className="mt-4 flex flex-wrap gap-x-3 gap-y-1 border-t border-line pt-3 text-[11px] text-muted">
            <li className="inline-flex items-center gap-1.5">
              <span aria-hidden className="size-2.5 rounded-sm bg-brand" /> Meta batida
            </li>
            <li className="inline-flex items-center gap-1.5">
              <span aria-hidden className="size-2.5 rounded-sm bg-brand/45" /> Abaixo da meta
            </li>
            {goal && (
              <li className="inline-flex items-center gap-1.5">
                <span aria-hidden className="w-3 border-t border-dashed border-[var(--chart-2)]" /> Meta
              </li>
            )}
          </ul>
        </Card>

        <Card>
          <CardHeader icon={<LineChart className="size-4" />} title="Evolução da hidratação" description="Total de água por dia, últimos 30 dias" />
          <ColumnChart
            // em litros: o eixo fica curto (0, 1, 2, 3) e não corta no celular
            data={last30.map((d) => ({ label: `${d.date.slice(8)}/${d.date.slice(5, 7)}`, title: shortDay(d.date), value: d.total / 1000 }))}
            ariaLabel="Água por dia nos últimos 30 dias"
            unit="Água (litros)"
            format={(v) => formatLiters(v * 1000)}
            goal={goal ? goal / 1000 : null}
          />
        </Card>
      </div>

      <Card>
        <CardHeader title="Histórico semanal" description="Média por dia em cada semana (segunda a domingo)" />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs text-muted">
                <th className="py-2 pr-3 font-medium">Semana</th>
                <th className="py-2 pr-3 font-medium">Média por dia</th>
                <th className="py-2 pr-3 font-medium">Meta batida</th>
                <th className="py-2 font-medium">Com registro</th>
              </tr>
            </thead>
            <tbody>
              {weekRows.map((w) => (
                <tr key={w.start} className="border-b border-line last:border-0">
                  <td className="py-2.5 pr-3">
                    {new Date(`${w.start}T12:00:00Z`).toLocaleDateString("pt-BR", { timeZone: "UTC", day: "2-digit", month: "2-digit" })}
                    {w.days.some((d) => d.date === today) && <span className="ml-1.5 text-xs text-muted">(atual)</span>}
                  </td>
                  <td className="py-2.5 pr-3 tabular-nums">{formatLiters(w.stats.average)}</td>
                  <td className="py-2.5 pr-3 tabular-nums">{w.stats.goalDays === null ? "—" : `${w.stats.goalDays} de ${w.stats.days} dias`}</td>
                  <td className="py-2.5 tabular-nums">
                    {w.stats.loggedDays} de {w.stats.days}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-muted">O dia de hoje não entra nas médias, porque ainda não terminou.</p>
      </Card>
    </div>
  );
}
