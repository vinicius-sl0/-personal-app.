import { Dumbbell, TrendingUp } from "lucide-react";
import type { LoadProgress as Load } from "@/lib/training-overview";
import { Card, CardHeader } from "@/components/ui/card";

const kg = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

// Evolução de carga: maior carga registrada em cada exercício nos últimos 30 dias, comparada com a
// maior dos 5 meses anteriores. Só séries com carga anotada (exercícios de peso corporal ficam fora).
export default function LoadProgress({ loads }: { loads: Load[] }) {
  return (
    <Card>
      <CardHeader icon={<TrendingUp className="size-4" />} title="Evolução de carga" description="Maior carga nos últimos 30 dias" />
      {loads.length === 0 ? (
        <p className="text-sm text-muted">Aparece quando as séries forem registradas com a carga (kg).</p>
      ) : (
        <ul className="divide-y divide-line">
          {loads.map((l) => {
            const delta = l.previous !== null ? l.best - l.previous : null;
            return (
              <li key={l.key} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg bg-subtle text-soft">
                  <Dumbbell className="size-4" />
                </span>
                <span className="min-w-0 flex-1 truncate text-sm">{l.name}</span>
                <span className="font-display font-semibold tabular-nums">{kg.format(l.best)} kg</span>
                <span
                  className={`w-16 text-right text-xs tabular-nums ${
                    delta && delta > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-muted"
                  }`}
                >
                  {delta === null ? "novo" : delta > 0 ? `+${kg.format(delta)} kg` : delta < 0 ? `${kg.format(delta)} kg` : "="}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
