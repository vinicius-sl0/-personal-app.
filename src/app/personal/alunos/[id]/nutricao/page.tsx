import { notFound } from "next/navigation";
import { Droplets, Target } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatClock } from "@/lib/attendance";
import { formatLiters, formatMl, percentOf } from "@/lib/hydration";
import { loadHydration } from "@/lib/hydration-data";
import { displayNumberCls } from "@/lib/ui";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardHeader } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/states";
import HydrationHistory from "@/components/nutrition/hydration-history";
import HydrationGoalForm from "./hydration-goal-form";

export const metadata = { title: "Nutrição do aluno" };

export default async function PersonalAlunoNutricaoPage({ params }: { params: Promise<{ id: string }> }) {
  await requireRole("personal");
  const { id } = await params;
  const supabase = await createClient();

  const { data: student } = await supabase.from("students").select("id, full_name").eq("id", id).maybeSingle();
  if (!student) notFound();

  const h = await loadHydration(supabase, id, 56);
  const pct = percentOf(h.todayTotal, h.goalMl);
  const first = student.full_name.split(" ")[0];

  return (
    <>
      <PageHeader
        back={{ href: `/personal/alunos/${id}`, label: student.full_name }}
        title="Nutrição"
        description={`Hidratação de ${first}: meta diária, o que foi registrado hoje e o histórico.`}
      />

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
