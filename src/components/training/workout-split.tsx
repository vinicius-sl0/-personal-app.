import type { WorkoutFrequency } from "@/lib/training-overview";

const perWeek = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

// Divisão dos treinos: quantas vezes cada treino foi concluído nos últimos 30 dias (e a média por semana).
export default function WorkoutSplit({ split }: { split: WorkoutFrequency[] }) {
  if (split.length === 0) return <p className="text-sm text-muted">Nenhum treino concluído nos últimos 30 dias.</p>;
  const max = Math.max(...split.map((s) => s.count));
  return (
    <ul className="space-y-3">
      {split.map((s, i) => (
        <li key={s.name}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
            <span className="flex min-w-0 items-center gap-2">
              <span aria-hidden className={`size-2 shrink-0 rounded-full ${i === 0 ? "bg-brand" : "bg-chrome"}`} />
              <span className="truncate">{s.name}</span>
            </span>
            <span className="shrink-0 tabular-nums text-muted">
              <strong className="font-semibold text-ink">{s.count}×</strong> · {perWeek.format(s.count / (30 / 7))}/sem
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-subtle-strong">
            <div
              className={`h-full origin-left rounded-full motion-safe:animate-[grow-x_.6s_ease-out_both] ${i === 0 ? "bg-brand" : "bg-chrome/70"}`}
              style={{ width: `${(s.count / max) * 100}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
