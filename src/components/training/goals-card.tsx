import Link from "next/link";
import { CheckCircle2, Target } from "lucide-react";
import { formatGoalValue, type GoalProgress } from "@/lib/goals";
import { formatDate } from "@/lib/assessment";
import { Card, CardHeader } from "@/components/ui/card";
import { GoalReached } from "./goal-reached";

// Uma meta: título, "atual / alvo", barra de progresso e de onde vem o número.
export function GoalItem({ g }: { g: GoalProgress }) {
  const fmt = (v: number) => formatGoalValue(v, g.decimals);
  const unit = g.unitLabel ? ` ${g.unitLabel}` : "";
  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <p className="flex min-w-0 items-center gap-2 text-sm font-medium">
          {g.done ? (
            <span aria-hidden className="relative size-4 shrink-0">
              <CheckCircle2 className="goal-check size-4 text-emerald-500" />
              <span className="goal-ring absolute inset-0 hidden rounded-full border-2 border-brand/70" />
            </span>
          ) : (
            <span aria-hidden className="size-4 shrink-0 rounded-full border-2 border-brand/70" />
          )}
          <span className="truncate">{g.title}</span>
        </p>
        <p className="shrink-0 text-sm tabular-nums text-soft">
          <strong className="font-semibold text-ink">{g.current !== null ? fmt(g.current) : "—"}</strong> / {fmt(g.target_value)}
          {unit}
        </p>
      </div>
      <div
        role="progressbar"
        aria-label={g.title}
        aria-valuenow={g.pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuetext={`${g.pct}%`}
        className="mt-2 h-2 overflow-hidden rounded-full bg-subtle-strong"
      >
        <div
          className={`goal-fill relative h-full origin-left rounded-full motion-safe:animate-[grow-x_.7s_ease-out_both] ${g.done ? "bg-emerald-500" : "bg-brand"}`}
          style={{ width: `${g.pct}%` }}
        >
          {g.done && <span aria-hidden className="goal-before absolute inset-0 hidden rounded-full bg-brand" />}
        </div>
      </div>
      <p className="mt-1 flex justify-between gap-3 text-[11px] text-muted">
        <span>
          {g.missing ??
            (g.current === null
              ? g.kind === "carga"
                ? "Ainda sem série registrada com carga"
                : g.kind === "medida"
                  ? "Ainda sem avaliação com esta medida"
                  : "Ainda sem progresso"
              : `${g.pct}% · ${g.sourceLabel}`)}
        </span>
        {g.due_date && <span className="shrink-0">até {formatDate(g.due_date)}</span>}
      </p>
    </div>
  );
}

export default function GoalsCard({
  goals,
  manageHref,
  emptyText,
  celebrateWeek,
}: {
  goals: GoalProgress[];
  manageHref?: string; // só o Personal gerencia
  emptyText: string;
  celebrateWeek?: string; // início da semana atual: liga a comemoração (só no Início do aluno)
}) {
  const active = goals.filter((g) => g.active);
  const done = active.filter((g) => g.done).length;
  return (
    <Card>
      <CardHeader
        icon={<Target className="size-4" />}
        title="Metas"
        description={active.length ? `${done} de ${active.length} concluída${active.length > 1 ? "s" : ""}` : undefined}
        action={
          manageHref ? (
            <Link href={manageHref} className="text-sm font-medium text-brand-ink hover:underline">
              {active.length ? "Gerenciar" : "Criar meta"}
            </Link>
          ) : undefined
        }
      />
      {active.length === 0 ? (
        <p className="text-sm text-muted">{emptyText}</p>
      ) : (
        <ul className="space-y-4">
          {active.map((g, i) => (
            <li key={g.id}>
              {g.done && celebrateWeek ? (
                // Alvo novo = conquista nova; a meta de frequência recomeça a cada semana.
                <GoalReached goalKey={`${g.id}:${g.target_value}${g.kind === "frequencia" ? `:${celebrateWeek}` : ""}`} order={i}>
                  <GoalItem g={g} />
                </GoalReached>
              ) : (
                <GoalItem g={g} />
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
