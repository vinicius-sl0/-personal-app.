import Link from "next/link";
import { Apple, BellRing, Droplets, History, Salad } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { loadHydration } from "@/lib/hydration-data";
import { todayIso } from "@/lib/hydration";
import { listMealPlans, loadMealPlan } from "@/lib/meal-plan-data";
import { isoWeekdayOf } from "@/lib/nutrition";
import { btnSecondaryCls } from "@/lib/ui";
import MealPlanView from "@/components/nutrition/meal-plan-view";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardHeader } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/states";
import HydrationHistory from "@/components/nutrition/hydration-history";
import WaterTracker from "./water-tracker";
import WaterReminderForm from "./water-reminder-form";

export const metadata = { title: "Nutrição" };

export default async function AlunoNutricaoPage() {
  const profile = await requireRole("aluno");
  const supabase = await createClient();

  const { data: student } = await supabase.from("students").select("id").eq("user_id", profile.id).maybeSingle();
  if (!student) {
    return (
      <>
        <PageHeader title="Nutrição" />
        <ErrorState message="Seu cadastro de aluno não foi encontrado. Fale com seu Personal." />
      </>
    );
  }

  const [hydration, { data: prefs, error: prefsError }, { plans, error: plansError }] = await Promise.all([
    loadHydration(supabase, student.id, 56),
    supabase
      .from("profiles")
      .select("water_reminder_enabled, water_reminder_hours, water_quiet_start, water_quiet_end, water_reminder_message")
      .eq("id", profile.id)
      .maybeSingle(),
    listMealPlans(supabase, student.id),
  ]);
  const active = plans.find((p) => p.status === "ativo");
  const { plan, error: planError } = active ? await loadMealPlan(supabase, active.id) : { plan: null, error: null };
  const previous = plans.filter((p) => p.status === "encerrado").length;

  return (
    <>
      <PageHeader title="Nutrição" description="Suas orientações de alimentação, a hidratação do dia e os lembretes para beber água." />

      <Card className="mb-6">
        <CardHeader
          icon={<Salad className="size-4" />}
          title={plan ? plan.title : "Orientações de alimentação"}
          description="Sugestões do seu Personal para cada dia da semana"
          action={
            <div className="flex flex-wrap justify-end gap-2">
              <Link href="/aluno/nutricao/alimentos" className={`${btnSecondaryCls} !h-9 text-xs`}>
                <Apple aria-hidden className="size-3.5" /> Guia de substituições
              </Link>
              {previous > 0 && (
                <Link href="/aluno/nutricao/planos" className={`${btnSecondaryCls} !h-9 text-xs`}>
                  <History aria-hidden className="size-3.5" /> Anteriores ({previous})
                </Link>
              )}
            </div>
          }
        />
        {(plansError || planError) && <ErrorState message={`Não foi possível carregar as orientações: ${plansError ?? planError}`} />}
        {plan ? (
          <MealPlanView meals={plan.meals} notes={plan.notes} today={isoWeekdayOf(todayIso())} />
        ) : (
          !plansError && <p className="text-sm text-muted">Seu Personal ainda não publicou orientações de alimentação para você.</p>
        )}
      </Card>

      <h2 className="mb-3 text-lg font-semibold">Hidratação</h2>

      {hydration.error && <ErrorState message={`Parte dos dados de hidratação não carregou: ${hydration.error}`} />}

      <div className="mb-4 grid items-start gap-4 lg:grid-cols-[1.1fr_1fr]">
        <Card>
          <CardHeader icon={<Droplets className="size-4" />} title="Água de hoje" description="Começa do zero todo dia; o histórico fica guardado." />
          <WaterTracker total={hydration.todayTotal} goal={hydration.goalMl} logs={hydration.todayLogs} />
        </Card>
        <Card>
          <CardHeader icon={<BellRing className="size-4" />} title="Lembretes de água" description="No app e no celular, nos horários que você escolher." />
          {prefs ? (
            <WaterReminderForm
              initial={{
                enabled: prefs.water_reminder_enabled,
                hours: prefs.water_reminder_hours,
                quietStart: prefs.water_quiet_start,
                quietEnd: prefs.water_quiet_end,
                message: prefs.water_reminder_message ?? "",
              }}
            />
          ) : (
            <ErrorState message={`Não foi possível carregar seus lembretes${prefsError ? `: ${prefsError.message}` : "."}`} />
          )}
        </Card>
      </div>

      <HydrationHistory series={hydration.series} goal={hydration.goalMl} />
    </>
  );
}
