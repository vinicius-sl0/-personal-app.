import Link from "next/link";
import { SetNoteButton, setNoteAt } from "@/components/set-note";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { loadExerciseImages } from "@/lib/exercise-image-data";
import { Play } from "lucide-react";
import { btnPrimaryCls, cardCls, displayNumberCls } from "@/lib/ui";
import { PageHeader } from "@/components/ui/page-header";
import { repsLabel, techniqueExplanation, type Technique } from "@/lib/workout-labels";

// Etiqueta neutra de grupo muscular (decisão: sem uma cor por grupo, para manter a identidade).
const chipCls = "rounded-md border border-line bg-subtle px-2 py-0.5 text-xs text-soft";

export const metadata = { title: "Treino" };

export default async function TreinoDetalhePage({
  params,
}: {
  params: Promise<{ workoutId: string }>;
}) {
  const { workoutId } = await params;
  const supabase = await createClient();

  // A RLS (workouts_select) só libera treinos de um plano ativo/encerrado do próprio aluno.
  const { data: workout } = await supabase
    .from("workouts")
    .select(
      "id, name, notes, workout_exercises(id, sets, reps_min, reps_max, reps_text, target_load_kg, rest_seconds, technique, technique_detail, notes, set_notes, position, exercises(id, name, instructions, muscle_groups!exercises_primary_muscle_group_id_fkey(name), equipment(name)))",
    )
    .eq("id", workoutId)
    .maybeSingle();

  if (!workout) notFound();

  const exercises = (workout.workout_exercises ?? []).slice().sort((a, b) => a.position - b.position);

  const totalSets = exercises.reduce((n, e) => n + e.sets, 0);
  // Grupos musculares trabalhados (principal de cada exercício), na ordem em que aparecem.
  const groups = [...new Set(exercises.map((e) => e.exercises?.muscle_groups?.name).filter((g): g is string => !!g))];
  const images = await loadExerciseImages(
    supabase,
    exercises.map((e) => e.exercises?.id).filter((x): x is string => !!x),
  );

  return (
    <div className="pb-28">
      <PageHeader
        back={{ href: "/aluno/treinos", label: "Meus treinos" }}
        title={workout.name}
        description={workout.notes ?? undefined}
      />

      {/* Resumo do treino */}
      <section aria-label="Resumo do treino" className={`${cardCls} mb-4 p-4 sm:p-5`}>
        <dl className="grid grid-cols-2 divide-x divide-line">
          <div className="pr-4">
            <dt className="text-xs text-muted">Exercícios</dt>
            <dd className={`text-2xl ${displayNumberCls}`}>{exercises.length}</dd>
          </div>
          <div className="pl-4">
            <dt className="text-xs text-muted">Séries no total</dt>
            <dd className={`text-2xl ${displayNumberCls}`}>{totalSets}</dd>
          </div>
        </dl>
        {groups.length > 0 && (
          <ul className="mt-4 flex flex-wrap gap-1.5 border-t border-line pt-3" aria-label="Grupos musculares do treino">
            {groups.map((g) => (
              <li key={g} className={chipCls}>
                {g}
              </li>
            ))}
          </ul>
        )}
      </section>

      <ol className="space-y-3">
        {exercises.map((we, i) => {
          const explanation = techniqueExplanation(we.technique as Technique, we.technique_detail);
          return (
            <li key={we.id} className={`${cardCls} p-4`}>
              <div className="flex items-start gap-3">
                {we.exercises?.id && images[we.exercises.id] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={images[we.exercises.id]} alt="" className="size-14 shrink-0 rounded-xl bg-subtle object-cover" />
                ) : (
                  <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-xl bg-subtle-strong font-display text-sm font-bold text-soft">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-3">
                    <p className="font-semibold leading-snug">{we.exercises?.name}</p>
                    <p className={`shrink-0 text-lg leading-none text-brand-ink ${displayNumberCls}`} aria-label={`${we.sets} séries de ${repsLabel(we.reps_min, we.reps_max, we.reps_text)} repetições`}>
                      {we.sets} × {repsLabel(we.reps_min, we.reps_max, we.reps_text)}
                    </p>
                  </div>
                  {(we.exercises?.muscle_groups?.name || we.exercises?.equipment?.name) && (
                    <p className="mt-1.5 flex flex-wrap gap-1.5">
                      {we.exercises?.muscle_groups?.name && <span className={chipCls}>{we.exercises.muscle_groups.name}</span>}
                      {we.exercises?.equipment?.name && <span className="text-xs text-muted">{we.exercises.equipment.name}</span>}
                    </p>
                  )}
                  {(we.target_load_kg || we.rest_seconds) && (
                    <dl className="mt-3 flex gap-5 border-t border-line pt-2.5 text-xs">
                      {we.target_load_kg ? (
                        <div className="flex items-baseline gap-1.5">
                          <dt className="text-muted">Carga</dt>
                          <dd className="font-semibold tabular-nums">{we.target_load_kg} kg</dd>
                        </div>
                      ) : null}
                      {we.rest_seconds ? (
                        <div className="flex items-baseline gap-1.5">
                          <dt className="text-muted">Descanso</dt>
                          <dd className="font-semibold tabular-nums">{we.rest_seconds}s</dd>
                        </div>
                      ) : null}
                    </dl>
                  )}
                  {explanation && (
                    <p className="mt-3 rounded-xl bg-brand-soft px-3 py-2 text-xs">
                      <strong className="text-brand-ink">Técnica:</strong> {explanation}
                    </p>
                  )}
                  {we.notes && <p className="mt-2 text-xs text-soft">Obs.: {we.notes}</p>}
                  {/* Séries com observação do Personal: toque no ícone para ler */}
                  {(we.set_notes ?? []).some((n) => n.trim()) && (
                    <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Séries com observação">
                      {(we.set_notes ?? []).map((n, si) =>
                        setNoteAt(we.set_notes, si) ? (
                          <li key={si} className="flex items-center gap-0.5 rounded-lg bg-subtle pl-2 text-xs">
                            <span className="text-muted">Série</span> <strong>{si + 1}</strong>
                            <SetNoteButton note={setNoteAt(we.set_notes, si)!} setNumber={si + 1} />
                          </li>
                        ) : null,
                      )}
                    </ul>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      <div className="fixed inset-x-0 bottom-[var(--tabbar,0px)] z-30 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur lg:left-64 lg:pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <div className="mx-auto max-w-2xl">
          <Link href={`/aluno/treinos/${workoutId}/executar`} className={btnPrimaryCls}>
            <Play aria-hidden className="size-5" /> Fazer check-in e começar
          </Link>
        </div>
      </div>
    </div>
  );
}
