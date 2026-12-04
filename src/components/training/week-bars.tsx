import Link from "next/link";
import { CalendarCheck } from "lucide-react";
import { formatMinutes } from "@/lib/calories";
import { STATUS_INFO, type AttendanceSummary, type DayStatus } from "@/lib/attendance";
import type { DayBar } from "@/lib/training-overview";
import { Card, CardHeader } from "@/components/ui/card";

// Cor de cada coluna pelo status do dia (mesmas cores de status da Frequência).
const BAR: Record<DayStatus, string> = {
  concluido: "bg-brand",
  treinando: "bg-sky-500",
  sem_checkout: "bg-amber-400",
  faltou: "bg-red-500/70",
  hoje: "border-2 border-dashed border-brand/60",
  previsto: "border border-dashed border-line-strong",
  folga: "bg-subtle-strong",
};
const LEGEND: { cls: string; label: string }[] = [
  { cls: "bg-brand", label: "Treino feito" },
  { cls: "bg-red-500/70", label: "Não foi" },
  { cls: "border border-dashed border-line-strong", label: "Previsto" },
  { cls: "bg-subtle-strong", label: "Folga" },
];

// Visão da semana: uma coluna por dia. Altura = tempo de treino (check-in → check-out); dias sem
// tempo medido ganham altura fixa só para mostrar o status (previsto, falta, folga).
export default function WeekBars({
  days,
  summary,
  href,
}: {
  days: DayBar[];
  summary: AttendanceSummary;
  href: string; // tela de Frequência completa
}) {
  const max = Math.max(60, ...days.map((d) => d.minutes));
  const heightOf = (d: DayBar) => {
    if (d.minutes > 0) return Math.max(18, Math.round((d.minutes / max) * 100));
    if (d.status === "concluido" || d.status === "treinando" || d.status === "sem_checkout") return 40;
    if (d.status === "faltou") return 14;
    if (d.status === "folga") return 8;
    return 30;
  };

  return (
    <Card className="flex flex-col">
      <CardHeader
        icon={<CalendarCheck className="size-4" />}
        title="Visão da semana"
        description={
          summary.planned
            ? `${summary.attendedPlanned} de ${summary.planned} dias combinados`
            : `${summary.completed} treino(s) concluído(s)`
        }
      />
      <ol className="grid min-h-44 flex-1 grid-cols-7 items-end gap-2 sm:gap-3" aria-label="Treinos de cada dia da semana">
        {days.map((d) => (
          <li key={d.date} className="flex h-full flex-col items-center justify-end gap-1.5">
            <span className="h-3.5 text-[10px] leading-none tabular-nums text-muted">{d.minutes > 0 ? `${Math.round(d.minutes)}′` : ""}</span>
            <div className="relative flex w-full flex-1 items-end justify-center">
              <span
                title={`${d.weekday.long}: ${STATUS_INFO[d.status].label}${d.minutes > 0 ? ` · ${formatMinutes(d.minutes)}` : ""}`}
                aria-label={`${d.weekday.long}: ${STATUS_INFO[d.status].label}${d.minutes > 0 ? `, ${formatMinutes(d.minutes)}` : ""}`}
                className={`absolute bottom-0 w-full max-w-9 origin-bottom rounded-md motion-safe:animate-grow ${BAR[d.status]}`}
                style={{ height: `${heightOf(d)}%` }}
              />
            </div>
            <span className={`text-[11px] ${d.status === "hoje" ? "font-semibold text-brand-ink" : "text-muted"}`}>{d.weekday.short}</span>
          </li>
        ))}
      </ol>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line pt-3">
        <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted">
          {LEGEND.map((l) => (
            <li key={l.label} className="inline-flex items-center gap-1.5">
              <span aria-hidden className={`size-2.5 rounded-sm ${l.cls}`} />
              {l.label}
            </li>
          ))}
        </ul>
        <Link href={href} className="text-sm font-medium text-brand-ink hover:underline">
          Frequência completa
        </Link>
      </div>
    </Card>
  );
}
