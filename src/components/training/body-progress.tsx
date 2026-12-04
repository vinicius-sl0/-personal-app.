"use client";

import { useState } from "react";
import Link from "next/link";
import { Ruler, TrendingDown, TrendingUp } from "lucide-react";
import { formatValue, type MetricSeries } from "@/lib/assessment";
import { segBtnCls, segGroupCls } from "@/lib/ui";
import { Card, CardHeader } from "@/components/ui/card";
import TrendChart from "@/components/charts/trend-chart";

// Evolução do corpo nas avaliações: abas por medida (peso, % gordura, massa magra/muscular, cintura),
// gráfico de área (TrendChart) e a variação desde a primeira avaliação.
export default function BodyProgress({ series, href }: { series: MetricSeries[]; href: string }) {
  const [active, setActive] = useState(0);
  const s = series[active];

  return (
    <Card className="flex flex-col">
      <CardHeader
        icon={<Ruler className="size-4" />}
        title="Evolução do corpo"
        description={s ? `${s.points.length} ${s.points.length === 1 ? "avaliação" : "avaliações"}` : "Nenhuma avaliação ainda"}
        action={
          <Link href={href} className="text-sm font-medium text-brand-ink hover:underline">
            Ver tudo
          </Link>
        }
      />
      {!s ? (
        <p className="grid flex-1 place-items-center rounded-xl border border-dashed border-line-strong px-4 py-10 text-center text-sm text-muted">
          Quando houver avaliações físicas, a evolução do peso e das medidas aparece aqui.
        </p>
      ) : (
        <>
          {series.length > 1 && (
            <div role="group" aria-label="Medida do gráfico" className={`${segGroupCls} mb-3 w-full overflow-x-auto sm:w-fit`}>
              {series.map((m, i) => (
                <button key={m.metric.id} type="button" aria-pressed={i === active} onClick={() => setActive(i)} className={`${segBtnCls(i === active)} shrink-0 whitespace-nowrap`}>
                  {m.metric.label}
                </button>
              ))}
            </div>
          )}
          <Summary s={s} />
          <TrendChart key={s.metric.id} points={s.points} label={s.metric.label} format={(v) => formatValue(v, s.metric)} height={190} showPeriods={false} />
        </>
      )}
    </Card>
  );
}

function Summary({ s }: { s: MetricSeries }) {
  const first = s.points[0];
  const last = s.points[s.points.length - 1];
  const delta = last.value - first.value;
  const Icon = delta > 0 ? TrendingUp : TrendingDown;
  return (
    <p className="mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <span className="font-display text-2xl font-semibold tabular-nums">{formatValue(last.value, s.metric)}</span>
      {s.points.length > 1 && delta !== 0 && (
        <span className="inline-flex items-center gap-1 text-xs text-soft">
          <Icon aria-hidden className="size-3.5" />
          {delta > 0 ? "+" : "−"}
          {formatValue(Math.abs(delta), s.metric)} desde a primeira
        </span>
      )}
    </p>
  );
}
