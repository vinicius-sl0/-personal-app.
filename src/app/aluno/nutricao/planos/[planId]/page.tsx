import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/assessment";
import { todayIso } from "@/lib/hydration";
import { loadMealPlan } from "@/lib/meal-plan-data";
import { isoWeekdayOf } from "@/lib/nutrition";
import { PageHeader } from "@/components/ui/page-header";
import { ErrorState } from "@/components/ui/states";
import MealPlanView from "@/components/nutrition/meal-plan-view";

export const metadata = { title: "Orientações de alimentação" };

// A RLS só entrega ao aluno os planejamentos dele que já foram publicados (atual ou histórico).
export default async function AlunoPlanoPage({ params }: { params: Promise<{ planId: string }> }) {
  await requireRole("aluno");
  const { planId } = await params;
  const supabase = await createClient();
  const { plan, error } = await loadMealPlan(supabase, planId);
  if (error) return <ErrorState message={`Não foi possível carregar: ${error}`} />;
  if (!plan) notFound();
  const day = (iso: string | null) => (iso ? formatDate(iso.slice(0, 10)) : "");

  return (
    <>
      <PageHeader
        back={{ href: "/aluno/nutricao/planos", label: "Orientações de alimentação" }}
        title={plan.title}
        description={plan.status === "ativo" ? `Atual, desde ${day(plan.activated_at)}.` : `Anterior: ${plan.activated_at ? `${day(plan.activated_at)} a ` : "até "}${day(plan.ended_at)}.`}
      />
      <MealPlanView meals={plan.meals} notes={plan.notes} today={isoWeekdayOf(todayIso())} />
    </>
  );
}
