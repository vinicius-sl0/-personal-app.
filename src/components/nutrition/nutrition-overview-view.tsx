import Link from "next/link";
import { AlertTriangle, Apple, CalendarRange, Salad, Users } from "lucide-react";
import { LOW_RATIO, NO_LOG_DAYS, type HydrationLevel, type NutritionOverview, type StudentNutritionRow } from "@/lib/nutrition-overview";
import { formatLiters, percentOf } from "@/lib/hydration";
import { PLAN_STATUS } from "@/lib/nutrition";
import { btnSecondaryCls } from "@/lib/ui";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardHeader, ListLink } from "@/components/ui/card";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/avatar";
import { Scoreboard } from "@/components/ui/scoreboard";
import { EmptyState, ErrorState } from "@/components/ui/states";
import TeamHydrationChart from "@/components/nutrition/team-hydration-chart";

const LEVEL: Record<HydrationLevel, { label: string; tone: BadgeTone }> = {
  ok: { label: "Em dia", tone: "success" },
  atencao: { label: "Um pouco abaixo", tone: "warning" },
  baixo: { label: "Consumo baixo", tone: "danger" },
  sem_meta: { label: "Sem meta", tone: "neutral" },
  sem_dados: { label: "Começou agora", tone: "neutral" },
};

const studentHref = (id: string) => `/personal/alunos/${id}/nutricao`;

// Motivos de atenção, do mais importante para o menos.
function reasonsOf(r: StudentNutritionRow) {
  const out: { text: string; weight: number }[] = [];
  if (r.level === "baixo") out.push({ text: `Pouca água: média de ${formatLiters(r.week.average)} por dia (${percentOf(r.week.average, r.goalMl)}% da meta)`, weight: 3 });
  if (r.daysSinceLog === null && r.series.length > NO_LOG_DAYS) out.push({ text: "Ainda não registrou água no app", weight: 2 });
  else if (r.daysSinceLog !== null && r.daysSinceLog >= NO_LOG_DAYS) out.push({ text: `Não registra água há ${r.daysSinceLog} dias`, weight: 2 });
  if (r.plan?.status !== "ativo") out.push({ text: r.plan ? "Orientação de alimentação ainda em rascunho" : "Sem orientação de alimentação", weight: 1 });
  if (!r.goalMl) out.push({ text: "Sem meta de água", weight: 1 });
  return out;
}

// Visão geral da Nutrição do Personal (etapa 3): só desenha; os dados vêm de loadNutritionOverview.
export default function NutritionOverviewView({ rows, weeks, error }: Omit<NutritionOverview, "today">) {
  const withPlan = rows.filter((r) => r.plan?.status === "ativo").length;
  const withGoal = rows.filter((r) => r.goalMl);
  const measured = withGoal.filter((r) => r.week.days > 0);
  const teamDays = measured.reduce((a, r) => a + r.week.days, 0);
  const teamHit = measured.reduce((a, r) => a + (r.week.goalDays ?? 0), 0);
  const withData = rows.filter((r) => r.week.days > 0);
  const avgWater = withData.length ? withData.reduce((a, r) => a + r.week.average, 0) / withData.length : null;
  const low = rows.filter((r) => r.level === "baixo").length;

  const attention = rows
    .map((r) => ({ r, reasons: reasonsOf(r) }))
    .filter((x) => x.reasons.length > 0)
    .sort((a, b) => Math.max(...b.reasons.map((x) => x.weight)) - Math.max(...a.reasons.map((x) => x.weight)) || a.r.name.localeCompare(b.r.name));

  return (
    <>
      <PageHeader
        title="Nutrição"
        description="Orientações de alimentação e hidratação de todos os alunos ativos."
        actions={
          <Link href="/personal/nutricao/alimentos" className={btnSecondaryCls}>
            <Apple aria-hidden className="size-4" /> Tabela de alimentos
          </Link>
        }
      />

      {error && <ErrorState message={`Parte dos dados não carregou: ${error}`} />}

      {rows.length === 0 ? (
        <EmptyState icon={<Users className="size-5" />} title="Nenhum aluno ativo" description="Quando seus alunos ativarem a conta, o resumo de nutrição deles aparece aqui." />
      ) : (
        <div className="space-y-6">
          <Scoreboard
            label="Resumo dos últimos 7 dias"
            items={[
              { label: "Com orientação publicada", value: `${withPlan} de ${rows.length}`, sub: "alunos ativos" },
              { label: "Água por dia", value: avgWater === null ? "—" : formatLiters(avgWater), sub: "média por aluno, 7 dias" },
              {
                label: "Dias com a meta batida",
                value: teamDays ? `${Math.round((teamHit / teamDays) * 100)}%` : "—",
                sub: withGoal.length ? `${withGoal.length} aluno(s) com meta` : "nenhum aluno com meta",
              },
              { label: "Consumo baixo", value: String(low), sub: `abaixo de ${Math.round(LOW_RATIO * 100)}% da meta` },
            ]}
          />

          <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
            <Card>
              <CardHeader icon={<AlertTriangle className="size-4" />} title="Precisam da sua atenção" description="Toque no aluno para ajustar a meta ou as orientações." />
              {attention.length === 0 ? (
                <p className="text-sm text-muted">Tudo em dia: todos com orientação publicada, meta de água e bebendo bem.</p>
              ) : (
                <ul className="space-y-2">
                  {attention.slice(0, 8).map(({ r, reasons }) => (
                    <li key={r.id}>
                      <ListLink href={studentHref(r.id)}>
                        <span className="flex items-center gap-3">
                          <Avatar name={r.name} size="sm" />
                          <span className="min-w-0">
                            <span className="block truncate font-semibold">{r.name}</span>
                            {reasons
                              .sort((a, b) => b.weight - a.weight)
                              .map((x) => (
                                <span key={x.text} className={`block text-sm ${x.weight >= 2 ? "text-red-700 dark:text-red-400" : "text-muted"}`}>
                                  {x.text}
                                </span>
                              ))}
                          </span>
                        </span>
                      </ListLink>
                    </li>
                  ))}
                  {attention.length > 8 && <li className="px-1 text-sm text-muted">e mais {attention.length - 8} aluno(s) na tabela abaixo.</li>}
                </ul>
              )}
            </Card>

            <Card>
              <CardHeader icon={<CalendarRange className="size-4" />} title="Hidratação por semana" description="Porcentagem dos dias em que os alunos com meta beberam a quantidade combinada." />
              {withGoal.length ? (
                <TeamHydrationChart weeks={weeks} />
              ) : (
                <p className="text-sm text-muted">Defina a meta de água dos alunos (na página de Nutrição de cada um) para ver este gráfico.</p>
              )}
            </Card>
          </div>

          <Card>
            <CardHeader icon={<Salad className="size-4" />} title="Todos os alunos" description="Média e meta batida contam os últimos 7 dias completos (sem hoje)." />

            {/* celular: cartões */}
            <ul className="grid grid-cols-1 gap-2 md:hidden">
              {rows.map((r) => (
                <li key={r.id}>
                  <ListLink href={studentHref(r.id)}>
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate font-semibold">{r.name}</span>
                      <Badge tone={LEVEL[r.level].tone}>{LEVEL[r.level].label}</Badge>
                    </span>
                    <span className="mt-1 block text-sm text-muted">
                      Hoje {formatLiters(r.todayMl)}
                      {r.goalMl ? ` de ${formatLiters(r.goalMl)}` : ""} · média {r.week.days ? formatLiters(r.week.average) : "—"}
                    </span>
                    <span className="block text-sm text-muted">Orientação: {r.plan ? PLAN_STATUS[r.plan.status].label.toLowerCase() : "nenhuma"}</span>
                  </ListLink>
                </li>
              ))}
            </ul>

            {/* computador: tabela */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-xs text-muted">
                    <th className="py-2 pr-3 font-medium">Aluno</th>
                    <th className="py-2 pr-3 font-medium">Orientação</th>
                    <th className="py-2 pr-3 text-right font-medium">Meta</th>
                    <th className="py-2 pr-3 text-right font-medium">Hoje</th>
                    <th className="py-2 pr-3 text-right font-medium">Média 7 dias</th>
                    <th className="py-2 pr-3 text-right font-medium">Meta batida</th>
                    <th className="py-2 pr-3 font-medium">Último registro</th>
                    <th className="py-2 font-medium">Situação</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const todayPct = percentOf(r.todayMl, r.goalMl);
                    return (
                      <tr key={r.id} className="border-b border-line last:border-0">
                        <td className="py-2.5 pr-3">
                          <Link href={studentHref(r.id)} className="font-medium hover:text-brand-ink">
                            {r.name}
                          </Link>
                        </td>
                        <td className="py-2.5 pr-3">
                          {r.plan ? <Badge tone={PLAN_STATUS[r.plan.status].tone}>{PLAN_STATUS[r.plan.status].label}</Badge> : <span className="text-muted">Nenhuma</span>}
                        </td>
                        <td className="py-2.5 pr-3 text-right tabular-nums">{r.goalMl ? formatLiters(r.goalMl) : "—"}</td>
                        <td className="py-2.5 pr-3 text-right tabular-nums">
                          {formatLiters(r.todayMl)}
                          {todayPct !== null && <span className="ml-1 text-xs text-muted">({todayPct}%)</span>}
                        </td>
                        <td className="py-2.5 pr-3 text-right tabular-nums">{r.week.days ? formatLiters(r.week.average) : "—"}</td>
                        <td className="py-2.5 pr-3 text-right tabular-nums">{r.week.goalDays === null || !r.week.days ? "—" : `${r.week.goalDays} de ${r.week.days} dias`}</td>
                        <td className="py-2.5 pr-3 text-muted">
                          {r.daysSinceLog === null ? "nunca" : r.daysSinceLog === 0 ? "hoje" : r.daysSinceLog === 1 ? "ontem" : `há ${r.daysSinceLog} dias`}
                        </td>
                        <td className="py-2.5">
                          <Badge tone={LEVEL[r.level].tone}>{LEVEL[r.level].label}</Badge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}
    </>
  );
}
