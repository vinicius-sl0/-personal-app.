import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { loadExerciseImages } from "@/lib/exercise-image-data";
import { DIFFICULTY_LABEL } from "@/lib/workout-labels";
import { btnPrimaryCls, errorCls } from "@/lib/ui";
import ExerciseLibrary, { type LibraryExercise } from "./exercise-library";
import { PageHeader } from "@/components/ui/page-header";

export const metadata = { title: "Exercícios" };

export default async function ExerciciosPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; grupo?: string; equip?: string; arquivados?: string }>;
}) {
  const { q, grupo, equip, arquivados } = await searchParams;
  const archived = arquivados === "1";
  const supabase = await createClient();

  // A RLS já devolve só os exercícios visíveis a este Personal. Busca e filtros são feitos na tela.
  const { data, error } = await supabase
    .from("exercises")
    .select(
      "id, name, difficulty, is_archived, muscle_groups!exercises_primary_muscle_group_id_fkey(name), equipment(name), exercise_media(kind, url)",
    )
    .eq("is_archived", archived)
    .order("name");

  const rows = data ?? [];
  const images = await loadExerciseImages(
    supabase,
    rows.filter((e) => e.exercise_media.some((m) => m.kind === "imagem")).map((e) => e.id),
  );
  const exercises: LibraryExercise[] = rows.map((e) => ({
    id: e.id,
    name: e.name,
    muscle_group: e.muscle_groups?.name ?? null,
    equipment: e.equipment?.name ?? null,
    difficulty: DIFFICULTY_LABEL[e.difficulty],
    archived: e.is_archived,
    video_url: e.exercise_media.find((m) => m.kind === "video")?.url ?? null,
    image_url: images[e.id] ?? null,
  }));

  return (
    <section className="space-y-4">
      <PageHeader
        title="Exercícios"
        actions={
          <Link href="/personal/exercicios/novo" className={`${btnPrimaryCls} !h-11 !w-auto px-4 text-sm`}>
            Novo exercício
          </Link>
        }
      />

      <div className="flex items-center gap-2 text-sm">
        <Link href="/personal/exercicios" className={!archived ? "font-semibold underline" : "text-muted"}>
          Ativos
        </Link>
        <span className="text-muted">·</span>
        <Link href="/personal/exercicios?arquivados=1" className={archived ? "font-semibold underline" : "text-muted"}>
          Arquivados
        </Link>
      </div>

      {error ? (
        <p className={errorCls}>Não foi possível carregar os exercícios: {error.message}</p>
      ) : (
        <ExerciseLibrary key={archived ? "arquivados" : "ativos"} exercises={exercises} initial={{ q, group: grupo, equip }} />
      )}
    </section>
  );
}
