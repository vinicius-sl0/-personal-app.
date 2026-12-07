import { notFound } from "next/navigation";
import Link from "next/link";
import { Droplets, Salad, Target } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatClock } from "@/lib/attendance";
import { formatLiters, formatMl, percentOf } from "@/lib/hydration";
import { loadHydration } from "@/lib/hydration-data";
import { listMealPlans } from "@/lib/meal-plan-data";
import { PLAN_STATUS } from "@/lib/nutrition";
import { formatDate } from "@/lib/assessment";
import { displayNumberCls } from "@/lib/ui";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardHeader, ListLink } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/states";
import { Badge } from "@/components/ui/badge";
import HydrationHistory from "@/components/nutrition/hydration-history";
import HydrationGoalForm from "./hydration-goal-form";
import NewPlanForm from "./new-plan-form";

export const metadata = { title: "Nutrição do aluno" };

export default async function PersonalAlunoNutricaoPage({ params }: { params: Promise<{ id: string }> }) {
  await requireRole("personal");
  const { id } = await params;
  const supabase = await createClient();

  const { data: student } = await supabase.from("students").select("id, full_name").eq("id", id).maybeSingle();
  if (!student) notFound();

  const [h, { plans, error: plansError }] = await Promise.all([loadHydration(supabase, id, 56), listMealPlans(supabase, id)]);
  const day = (iso: string | null) => (iso ? formatDate(iso.slice(0, 10)) : "");
  const groups = [
    { key: "ativo", title: "Publicado (o aluno vê)", list: plans.filter((p) => p.status === "ativo") },
    { key: "rascunho", title: "Rascunhos", list: plans.filter((p) => p.status === "rascunho") },
    { key: "encerrado", title: "Histórico", list: plans.filter((p) => p.status === "encerrado") },
  ] as const;
  const pct = percentOf(h.todayTotal, h.goalMl);
  const first = student.full_name.split(" ")[0];

  return (
    <>
      <PageHeader
        back={{ href: `/personal/alunos/${id}`, label: student.full_name }}
        title="Nutrição"
        description={`Orientações de alimentação e hidratação de ${first}.`}
      />

      <div className="mb-6 grid items-start gap-4 lg:grid-cols-[1.2fr_1fr]">
        <Card>
          <CardHeader icon={<Salad className="size-4" />} title="Orientações de alimentação" description="Planejamento semanal por refeição, com calorias aproximadas" />
          {plansError && <ErrorState message={`Não foi possível carregar os planejamentos: ${plansError}`} />}
          {!plansError && plans.length === 0 && <p className="text-sm text-muted">Nenhum planejamento ainda. Crie o primeiro ao lado.</p>}
          <div className="space-y-4">
            {groups.map(
              (g) =>
                g.list.length > 0 && (
                  <section key={g.key}>
                    <h3 className="mb-1 text-xs font-medium text-muted">{g.title}</h3>
                    <ul className="space-y-2">
                      {g.list.map((p) => (
                        <li key={p.id}>
                          <ListLink href={`/personal/alunos/${id}/nutricao/planos/${p.id}`} aside={<Badge tone={PLAN_STATUS[p.status].tone} dot>{PLAN_STATUS[p.status].label}</Badge>}>
                            <span className="font-medium">{p.title}</span>
                            <span className="block text-xs text-muted">
                              {p.status === "ativo" && `Publicado em ${day(p.activated_at)}`}
                              {p.status === "rascunho" && `Criado em ${day(p.created_at)}`}
                              {p.status === "encerrado" && `${p.activated_at ? `${day(p.activated_at)} a ` : "Até "}${day(p.ended_at)}`}
                            </span>
                          </ListLink>
                        </li>
                      ))}
                    </ul>
                  </section>
                ),
            )}
          </div>
        </Card>
        <Card>
          <CardHeader title="Novo planejamento" description="Começa como rascunho: o aluno só vê depois que você publicar." />
          <NewPlanForm studentId={id} plans={plans.map((p) => ({ id: p.id, title: p.title }))} />
          <p className="mt-4 text-sm text-muted">
            As calorias vêm da sua{" "}
            <Link href="/personal/nutricao/alimentos" className="font-medium text-brand-ink hover:underline">
              tabela de alimentos
            </Link>
            .
          </p>
        </Card>
      </div>

      <h2 className="mb-3 text-lg font-semibold">Hidratação</h2>

      {h.error && <ErrorState message={`Parte dos dados de hidratação não carregou: ${h.error}`} />}

      <div className="mb-4 grid items-start gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader icon={<Droplets className="size-4" />} title="Hoje" description={h.todayLogs[0] ? `Último registro às ${formatClock(h.todayLogs[0].logged_at)}` : "Nenhum registro hoje ainda"} />
          <p>
            <span className={`text-4xl leading-none ${displayNumberCls}`}>{formatLiters(h.todayTotal)}</span>
            {h.goalMl && <span className="ml-2 text-soft">de {formatLiters(h.goalMl)}</span>}
            {pct !== null && <span className={`ml-3 text-xl ${displayNumberCls} ${pct >= 100 ? "text-brand-ink" : "text-soft"}`}>{pct}%</span>}
          </p>
          {h.goalMl && (
            <div className="mt-3 h-3 overflow-hidden rounded-full bg-subtle-strong" aria-hidden>
              <div className="h-full rounded-full bg-brand" style={{ width: `${Math.min(100, pct ?? 0)}%` }} />
            </div>
          )}
          <p className="mt-3 text-sm text-muted">
            {h.todayLogs.length} registro(s) hoje{h.todayLogs.length ? `: ${h.todayLogs.map((l) => formatMl(l.amount_ml)).reverse().join(" + ")}` : ""}. Só o aluno registra a água.
          </p>
        </Card>
        <Card>
          <CardHeader icon={<Target className="size-4" />} title="Meta diária de água" description={h.goalMl ? `Atual: ${formatMl(h.goalMl)} por dia` : "Ainda não definida"} />
          <HydrationGoalForm studentId={id} goalMl={h.goalMl} />
        </Card>
      </div>

      <HydrationHistory series={h.series} goal={h.goalMl} />
    </>
  );
}
