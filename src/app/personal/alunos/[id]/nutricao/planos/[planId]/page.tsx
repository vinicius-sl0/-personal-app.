import { notFound } from "next/navigation";
import { Info } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { WEEKDAYS } from "@/lib/attendance";
import { loadMealPlan } from "@/lib/meal-plan-data";
import { DISCLAIMER, fmtG, fmtKcal, PLAN_STATUS, sortMeals, sumMacros, weekSummary, type FoodRow } from "@/lib/nutrition";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/badge";
import { LinkTabs } from "@/components/ui/tabs";
import { Scoreboard } from "@/components/ui/scoreboard";
import { ErrorState } from "@/components/ui/states";
import { AddMealForm, CopyDayForm, MealEditor, PlanControls } from "./editor-parts";

export const metadata = { title: "Orientações de alimentação" };

export default async function MealPlanEditorPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; planId: string }>;
  searchParams: Promise<{ dia?: string }>;
}) {
  const profile = await requireRole("personal");
  const { id, planId } = await params;
  const { dia } = await searchParams;
  const supabase = await createClient();

  const [{ data: student }, { plan, error }, { data: foods }] = await Promise.all([
    supabase.from("students").select("id, full_name").eq("id", id).maybeSingle(),
    loadMealPlan(supabase, planId),
    supabase.from("foods").select("id, name, category, kcal, protein_g, carb_g, fat_g, household, is_archived").eq("owner_id", profile.id).eq("is_archived", false).order("name"),
  ]);
  if (!student) notFound();
  if (error) return <ErrorState message={`Não foi possível carregar o planejamento: ${error}`} />;
  if (!plan || plan.student_id !== id) notFound();

  const daysWithMeals = [...new Set(plan.meals.map((m) => m.weekday))];
  const requested = Number(dia);
  const day = requested >= 1 && requested <= 7 ? requested : (daysWithMeals.sort()[0] ?? 1);
  const dayMeals = sortMeals(plan.meals.filter((m) => m.weekday === day));
  const dayTotal = sumMacros(dayMeals.flatMap((m) => m.items));
  const week = weekSummary(plan.meals);
  const st = PLAN_STATUS[plan.status];
  const base = `/personal/alunos/${id}/nutricao/planos/${planId}`;

  return (
    <>
      <PageHeader
        back={{ href: `/personal/alunos/${id}/nutricao`, label: `Nutrição de ${student.full_name.split(" ")[0]}` }}
        eyebrow={`Orientações de alimentação de ${student.full_name}`}
        title={plan.title}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            <Badge tone={st.tone} dot>
              {st.label}
            </Badge>
            {plan.status === "rascunho" && <span>O aluno só vê depois de publicado.</span>}
            {plan.status === "ativo" && <span>O aluno já vê. As alterações aparecem na hora.</span>}
            {plan.status === "encerrado" && <span>No histórico do aluno.</span>}
          </span>
        }
      />

      <div className="space-y-4">
        <PlanControls planId={plan.id} title={plan.title} notes={plan.notes} status={plan.status} />

        <p className="flex items-start gap-2 rounded-xl border border-brand/30 bg-brand-soft/60 px-3 py-2.5 text-sm text-soft">
          <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-brand-ink" />
          {DISCLAIMER} O aluno vê este aviso junto com o planejamento.
        </p>

        <Scoreboard
          label="Resumo"
          items={[
            { label: "Média por dia", value: week.avgPerDay ? fmtKcal(week.avgPerDay) : "—", sub: `${week.daysWithMeals} de 7 dias com refeições` },
            { label: "Média por refeição", value: week.avgPerMeal ? fmtKcal(week.avgPerMeal) : "—", sub: `${week.meals} refeição(ões) na semana` },
            {
              label: `Total de ${WEEKDAYS.find((w) => w.value === day)?.long.toLowerCase()}`,
              value: dayTotal.kcal ? fmtKcal(dayTotal.kcal) : "—",
              sub: dayMeals.length ? `P ${fmtG(dayTotal.protein_g)} · C ${fmtG(dayTotal.carb_g)} · G ${fmtG(dayTotal.fat_g)}` : "sem refeições",
            },
          ]}
        />

        <LinkTabs
          label="Dia da semana"
          active={String(day)}
          tabs={WEEKDAYS.map((w) => {
            const n = plan.meals.filter((m) => m.weekday === w.value).length;
            return { key: String(w.value), href: `${base}?dia=${w.value}`, label: n ? `${w.short} (${n})` : w.short };
          })}
        />

        {dayMeals.length > 0 && (
          <ol className="grid items-start gap-4 lg:grid-cols-2">
            {dayMeals.map((m) => (
              <li key={m.id}>
                <MealEditor meal={m} foods={(foods ?? []) as FoodRow[]} studentId={id} planId={plan.id} />
              </li>
            ))}
          </ol>
        )}

        <AddMealForm key={day} planId={plan.id} weekday={day} />
        {dayMeals.length > 0 && <CopyDayForm key={`c${day}`} planId={plan.id} from={day} daysWithMeals={daysWithMeals} />}
      </div>
    </>
  );
}
