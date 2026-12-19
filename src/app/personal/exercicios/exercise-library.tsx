"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Library } from "lucide-react";
import { CatalogFilters, staggerCls, staggerStyle, useCatalog, type CatalogItem } from "@/components/exercise-catalog";
import { ExerciseCover, VideoSheet, type PlayingVideo } from "@/components/exercise-cover";
import { EmptyState } from "@/components/ui/states";
import { btnPrimaryCls } from "@/lib/ui";
import ExerciseRowActions from "./exercise-actions";

export type LibraryExercise = CatalogItem & { difficulty: string; archived: boolean; video_url: string | null; image_url: string | null };

export default function ExerciseLibrary({
  exercises,
  initial,
}: {
  exercises: LibraryExercise[];
  initial: { q?: string; group?: string; equip?: string };
}) {
  const catalog = useCatalog(exercises, initial);
  const [video, setVideo] = useState<PlayingVideo | null>(null);
  const { q, group, equip } = catalog;

  // Guarda busca e filtros no endereço: voltar da edição de um exercício mantém a lista como estava.
  useEffect(() => {
    const t = setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      for (const [key, value] of Object.entries({ q, grupo: group, equip })) {
        if (value) params.set(key, value);
        else params.delete(key);
      }
      const query = params.toString();
      if (query !== window.location.search.slice(1)) window.history.replaceState(null, "", window.location.pathname + (query && `?${query}`));
    }, 300);
    return () => clearTimeout(t);
  }, [q, group, equip]);

  if (exercises.length === 0) {
    return (
      <EmptyState
        icon={<Library className="size-5" />}
        title="Nenhum exercício aqui"
        description="Cadastre exercícios com vídeo para usar nas fichas dos alunos."
        action={
          <Link href="/personal/exercicios/novo" className={`${btnPrimaryCls} !h-11 !w-auto px-5 text-sm`}>
            Novo exercício
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-3">
      <CatalogFilters catalog={catalog} />
      {catalog.list.length === 0 && <EmptyState title="Nenhum exercício encontrado" description="Tente outra busca, outro grupo ou outro equipamento." />}
      <ul key={`${group}|${equip}`} className={`space-y-3 transition-opacity ${catalog.stale ? "opacity-40" : ""}`}>
        {catalog.list.map((ex, i) => {
          const detail = [ex.muscle_group, ex.equipment, ex.difficulty].filter(Boolean).join(" · ");
          return (
            <li
              key={ex.id}
              style={staggerStyle(i)}
              className={`flex gap-3 rounded-2xl border border-line bg-card p-3 [contain-intrinsic-size:auto_130px] [content-visibility:auto] sm:p-4 ${staggerCls(i)}`}
            >
              <ExerciseCover
                name={ex.name}
                videoUrl={ex.video_url}
                imageUrl={ex.image_url}
                onPlay={() => setVideo({ name: ex.name, url: ex.video_url!, detail })}
              />
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 font-semibold leading-snug">{ex.name}</p>
                <p className="mt-0.5 text-sm text-muted">{detail}</p>
                <ExerciseRowActions id={ex.id} archived={ex.archived} />
              </div>
            </li>
          );
        })}
      </ul>
      <VideoSheet video={video} onClose={() => setVideo(null)} />
    </div>
  );
}
