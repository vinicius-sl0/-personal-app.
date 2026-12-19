"use client";

import { useState } from "react";
import { Check, Plus } from "lucide-react";
import { CatalogFilters, staggerCls, staggerStyle, useCatalog } from "@/components/exercise-catalog";
import { ExerciseCover, VideoSheet, type PlayingVideo } from "@/components/exercise-cover";
import { Modal } from "@/components/ui/modal";
import { btnPrimaryCls, btnSecondaryCls } from "@/lib/ui";

export type ExerciseOption = {
  id: string;
  name: string;
  muscle_group: string | null;
  equipment: string | null;
  video_url: string | null;
};

// Folha para escolher um ou vários exercícios de uma vez; entram no treino na ordem do toque.
export default function ExercisePicker({ exercises, onAdd }: { exercises: ExerciseOption[]; onAdd: (exercises: ExerciseOption[]) => void }) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [video, setVideo] = useState<PlayingVideo | null>(null);
  const catalog = useCatalog(exercises);

  function close() {
    setOpen(false);
    setPicked([]);
    catalog.setQ("");
  }
  function confirmPick() {
    const byId = new Map(exercises.map((e) => [e.id, e]));
    onAdd(picked.flatMap((id) => byId.get(id) ?? []));
    close();
  }
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  return (
    <div>
      <button type="button" onClick={() => setOpen(true)} className={btnSecondaryCls}>
        <Plus aria-hidden className="size-4" /> Adicionar exercício
      </button>

      <Modal
        open={open}
        onClose={close}
        title="Montar o treino"
        wide
        flush
        footer={
          picked.length === 0 ? (
            <p className="w-full py-2.5 text-center text-sm text-muted">Toque nos exercícios para montar o treino</p>
          ) : (
            <button type="button" onClick={confirmPick} className={btnPrimaryCls}>
              Adicionar {picked.length} {picked.length === 1 ? "exercício" : "exercícios"} ao treino
            </button>
          )
        }
      >
        {open && (
          <>
            <div className="border-b border-line px-4 py-3">
              <CatalogFilters catalog={catalog} />
            </div>
            {catalog.list.length === 0 && <p className="px-5 py-10 text-center text-sm text-muted">Nenhum exercício encontrado. Tente outra busca ou outro grupo.</p>}
            <ul key={`${catalog.group}|${catalog.equip}`} className={`divide-y divide-line transition-opacity ${catalog.stale ? "opacity-40" : ""}`}>
              {catalog.list.map((ex, i) => {
                const on = picked.includes(ex.id);
                const detail = [ex.muscle_group, ex.equipment].filter(Boolean).join(" · ");
                return (
                  <li
                    key={ex.id}
                    style={staggerStyle(i)}
                    className={`flex items-center gap-3 px-4 py-2.5 [contain-intrinsic-size:auto_85px] [content-visibility:auto] ${staggerCls(i)} ${on ? "bg-brand-soft" : ""}`}
                  >
                    <ExerciseCover name={ex.name} videoUrl={ex.video_url} onPlay={() => setVideo({ name: ex.name, url: ex.video_url!, detail })} />
                    <button type="button" aria-pressed={on} onClick={() => toggle(ex.id)} className="flex min-h-16 min-w-0 flex-1 items-center gap-3 text-left">
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 text-sm font-medium">{ex.name}</span>
                        <span className="block truncate text-xs text-muted">{detail}</span>
                      </span>
                      <span
                        key={on ? "on" : "off"}
                        aria-hidden
                        className={`grid size-9 shrink-0 place-items-center rounded-full border ${on ? "animate-pop border-brand bg-brand text-brand-contrast" : "border-line-strong text-soft"}`}
                      >
                        {on ? <Check className="size-4" /> : <Plus className="size-4" />}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Modal>
      <VideoSheet video={video} onClose={() => setVideo(null)} />
    </div>
  );
}
