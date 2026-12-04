import { CalendarCheck, Clock3, Dumbbell, Flame, TrendingDown, TrendingUp } from "lucide-react";
import { formatMinutes } from "@/lib/calories";
import type { AttendanceSummary } from "@/lib/attendance";
import type { WeekTotals } from "@/lib/training-overview";
import { cardCls, displayNumberCls } from "@/lib/ui";

const int = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

// Variação contra a semana anterior. Subir = verde; cair = neutro (menos volume nem sempre é ruim).
function Delta({ now, before }: { now: number; before: number }) {
  if (before <= 0 || now === before) return <span className="text-muted">igual à semana passada</span>;
  const pct = Math.round(((now - before) / before) * 100);
  const up = pct > 0;
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <span className={`inline-flex items-center gap-1 ${up ? "text-emerald-600 dark:text-emerald-400" : "text-soft"}`}>
      <Icon aria-hidden className="size-3.5" />
      {up ? "+" : ""}
      {pct}% <span className="text-muted">vs. semana passada</span>
    </span>
  );
}

function Stat({
  icon,
  label,
  value,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className={`${cardCls} flex min-w-0 flex-col p-4 sm:p-5`}>
      <div className="flex items-center gap-2.5">
        <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg bg-subtle text-brand-ink">
          {icon}
        </span>
        <p className="truncate text-sm text-muted">{label}</p>
      </div>
      <p className={`mt-3 truncate text-2xl sm:text-3xl ${displayNumberCls}`}>{value}</p>
      <div className="mt-auto pt-2 text-xs">{children}</div>
    </div>
  );
}

// Resumo da semana atual (segunda a domingo): treinos, calorias ≈, tempo e volume.
export default function WeekStats({ week, prev, summary }: { week: WeekTotals; prev: WeekTotals; summary: AttendanceSummary }) {
  const goal = summary.planned;
  const done = goal ? summary.attendedPlanned : week.done;
  const pct = goal ? Math.min(100, Math.round((done / goal) * 100)) : 0;

  return (
    <section aria-label="Resumo da semana" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Stat icon={<CalendarCheck className="size-4" />} label="Esta semana" value={goal ? `${done}/${goal}` : done}>
        {goal ? (
          <>
            <div
              role="progressbar"
              aria-label="Dias combinados cumpridos"
              aria-valuenow={done}
              aria-valuemin={0}
              aria-valuemax={goal}
              className="h-1.5 overflow-hidden rounded-full bg-subtle-strong"
            >
              <div className="h-full rounded-full bg-brand transition-[width] duration-700" style={{ width: `${pct}%` }} />
            </div>
            <p className="mt-1.5 text-muted">
              dias combinados{summary.missed > 0 && <span className="text-red-600 dark:text-red-400"> · {summary.missed} falta{summary.missed > 1 ? "s" : ""}</span>}
              {summary.extraDays > 0 && ` · ${summary.extraDays} extra`}
            </p>
          </>
        ) : (
          <span className="text-muted">treino(s) concluído(s)</span>
        )}
      </Stat>
      <Stat icon={<Flame className="size-4" />} label="Calorias ≈" value={week.kcal > 0 ? int.format(Math.round(week.kcal)) : "—"}>
        {week.kcal > 0 ? <Delta now={week.kcal} before={prev.kcal} /> : <span className="text-muted">aparece após o check-out</span>}
      </Stat>
      <Stat icon={<Clock3 className="size-4" />} label="Tempo" value={week.minutes > 0 ? formatMinutes(week.minutes) : "—"}>
        {week.minutes > 0 ? <Delta now={week.minutes} before={prev.minutes} /> : <span className="text-muted">do check-in ao check-out</span>}
      </Stat>
      <Stat icon={<Dumbbell className="size-4" />} label="Volume" value={week.volumeKg > 0 ? `${int.format(week.volumeKg)} kg` : week.sets ? `${week.sets} séries` : "—"}>
        {week.volumeKg > 0 ? <Delta now={week.volumeKg} before={prev.volumeKg} /> : <span className="text-muted">séries × repetições × carga</span>}
      </Stat>
    </section>
  );
}
