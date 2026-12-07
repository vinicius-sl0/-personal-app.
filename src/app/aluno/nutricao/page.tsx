import { BellRing, Droplets } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { loadHydration } from "@/lib/hydration-data";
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

  const [hydration, { data: prefs, error: prefsError }] = await Promise.all([
    loadHydration(supabase, student.id, 56),
    supabase
      .from("profiles")
      .select("water_reminder_enabled, water_reminder_hours, water_quiet_start, water_quiet_end, water_reminder_message")
      .eq("id", profile.id)
      .maybeSingle(),
  ]);

  return (
    <>
      <PageHeader title="Nutrição" description="Sua hidratação do dia, o histórico e os lembretes para beber água." />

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
