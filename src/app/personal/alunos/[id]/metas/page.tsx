import { notFound } from "next/navigation";
import { Plus, Target } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { loadGoals } from "@/lib/goals-data";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { GoalItem } from "@/components/training/goals-card";
import GoalForm from "./goal-form";
import GoalControls from "./goal-controls";

export const metadata = { title: "Metas do aluno" };

export default async function MetasAlunoPage({ params }: { params: Promise<{ id: string }> }) {
  await requireRole("personal");
  const { id } = await params;
  const supabase = await createClient();

  const { data: student } = await supabase.from("students").select("id, full_name").eq("id", id).maybeSingle();
  if (!student) notFound();

  const [{ goals, error }, { data: exercises }, { data: metrics }] = await Promise.all([
    loadGoals(supabase, id),
    supabase.from("exercises").select("id, name").eq("is_archived", false).order("name"),
    supabase.from("assessment_metrics").select("id, label, unit").eq("is_active", true).eq("value_type", "numeric").order("sort_order"),
  ]);

  const active = goals.filter((g) => g.active);
  const paused = goals.filter((g) => !g.active);

  return (
    <>
      <PageHeader
        back={{ href: `/personal/alunos/${id}`, label: student.full_name }}
        title="Metas"
        description={`Metas de ${student.full_name.split(" ")[0]}, com progresso automático pelos treinos e avaliações.`}
      />

      <div className="grid items-start gap-4 lg:grid-cols-[1fr_1.1fr]">
        <Card>
          <CardHeader icon={<Plus className="size-4" />} title="Nova meta" />
          <GoalForm
            studentId={id}
            exercises={exercises ?? []}
            metrics={(metrics ?? []).map((m) => ({ id: m.id, name: m.label, unit: m.unit }))}
          />
        </Card>

        <div className="space-y-4">
          {error && <ErrorState message={`Não foi possível carregar as metas: ${error}`} />}
          {!error && goals.length === 0 && (
            <EmptyState icon={<Target className="size-5" />} title="Nenhuma meta ainda" description="Crie a primeira ao lado. O aluno vê as metas ativas no Início dele." />
          )}
          {active.length > 0 && (
            <Card>
              <CardHeader icon={<Target className="size-4" />} title="Ativas" description="O aluno vê estas metas" />
              <ul className="divide-y divide-line">
                {active.map((g) => (
                  <li key={g.id} className="py-4 first:pt-0 last:pb-0">
                    <GoalItem g={g} />
                    <GoalControls goal={g} studentId={id} />
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {paused.length > 0 && (
            <Card>
              <CardHeader title="Pausadas" description="O aluno não vê estas metas" />
              <ul className="divide-y divide-line opacity-80">
                {paused.map((g) => (
                  <li key={g.id} className="py-4 first:pt-0 last:pb-0">
                    <GoalItem g={g} />
                    <GoalControls goal={g} studentId={id} />
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
