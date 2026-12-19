import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Dumbbell, Eye } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth";
import { loadExerciseImages } from "@/lib/exercise-image-data";
import { repsLabel, techniqueExplanation, type Technique } from "@/lib/workout-labels";
import { btnPrimaryCls, btnSecondaryCls } from "@/lib/ui";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState, ErrorState } from "@/components/ui/states";
import MarkOpened from "./mark-opened";
import WorkoutsPreview, { type PreviewWorkout } from "./workouts-preview";

export const metadata = { title: "Visão do aluno" };

// "Ver como aluno": a ficha PUBLICADA, só para leitura. Não entra na conta do aluno nem mostra
// nada que o Personal já não possa ver (a RLS é a da sessão do Personal).
export default async function VisaoDoAlunoPage({ params }: { params: Promise<{ id: string }> }) {
  await requireRole("personal");
  const { id } = await params;
  const supabase = await createClient();

  const [{ data: student }, { data: plan, error }] = await Promise.all([
    supabase.from("students").select("id, full_name").eq("id", id).maybeSingle(),
    supabase
      .from("workout_plans")
      .select(
        "id, name, objective, workouts(id, name, notes, position, workout_exercises(id, sets, reps_min, reps_max, reps_text, target_load_kg, rest_seconds, technique, technique_detail, notes, set_notes, position, exercises(id, name, muscle_groups!exercises_primary_muscle_group_id_fkey(name), exercise_media(kind, url))))",
      )
      .eq("student_id", id)
      .eq("is_template", false)
      .eq("status", "ativo")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (!student) notFound();

  const rows = (plan?.workouts ?? []).slice().sort((a, b) => a.position - b.position);
  const images = await loadExerciseImages(
    supabase,
    rows.flatMap((w) => w.workout_exercises.map((we) => we.exercises?.id)).filter((x): x is string => !!x),
  );
  const workouts: PreviewWorkout[] = rows.map((w) => ({
    id: w.id,
    name: w.name,
    notes: w.notes,
    exercises: w.workout_exercises
      .slice()
      .sort((a, b) => a.position - b.position)
      .map((we) => ({
        id: we.id,
        name: we.exercises?.name ?? "Exercício",
        group: we.exercises?.muscle_groups?.name ?? null,
        videoUrl: we.exercises?.exercise_media.find((m) => m.kind === "video")?.url ?? null,
        imageUrl: (we.exercises && images[we.exercises.id]) ?? null,
        prescription: `${we.sets} × ${repsLabel(we.reps_min, we.reps_max, we.reps_text)}`,
        details: [we.target_load_kg ? `${we.target_load_kg} kg` : "", we.rest_seconds ? `descanso ${we.rest_seconds}s` : ""].filter(Boolean),
        technique: techniqueExplanation(we.technique as Technique, we.technique_detail),
        notes: we.notes,
        setNotes: (we.set_notes ?? []).map((text, i) => ({ set: i + 1, text: text.trim() })).filter((n) => n.text),
      })),
  }));

  return (
    <div className="mx-auto max-w-2xl">
      <MarkOpened />
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand/40 bg-brand-soft px-4 py-3">
        <p className="inline-flex items-center gap-2 text-sm font-semibold">
          <Eye aria-hidden className="size-4 text-brand-ink" /> Visão de {student.full_name.split(" ")[0]}
        </p>
        <Link href={`/personal/alunos/${id}`} className={`${btnSecondaryCls} !h-9`}>
          <ArrowLeft aria-hidden className="size-4" /> Voltar ao painel
        </Link>
      </div>

      {error && <ErrorState message={`Não foi possível carregar a ficha: ${error.message}`} />}
      {!error && !plan && (
        <EmptyState
          icon={<Dumbbell className="size-5" />}
          title="Nenhuma ficha publicada"
          description="O aluno ainda não vê nenhum treino. Rascunhos só aparecem para ele depois de publicados."
          action={
            <Link href={`/personal/alunos/${id}/treinos/novo`} className={`${btnPrimaryCls} !h-11 !w-auto px-5 text-sm`}>
              Montar uma ficha
            </Link>
          }
        />
      )}
      {plan && (
        <>
          <PageHeader title={plan.name} description={plan.objective ?? undefined} />
          <WorkoutsPreview workouts={workouts} />
        </>
      )}
    </div>
  );
}
