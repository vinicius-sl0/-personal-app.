"use client";

import { useState } from "react";
import { ExerciseCover, VideoSheet, type PlayingVideo } from "@/components/exercise-cover";
import { cardCls, displayNumberCls } from "@/lib/ui";

export type PreviewWorkout = {
  id: string;
  name: string;
  notes: string | null;
  exercises: {
    id: string;
    name: string;
    group: string | null;
    videoUrl: string | null;
    imageUrl: string | null;
    prescription: string; // "3 × 8 a 12"
    details: string[]; // carga, descanso
    technique: string | null;
    notes: string | null;
    setNotes: { set: number; text: string }[];
  }[];
};

export default function WorkoutsPreview({ workouts }: { workouts: PreviewWorkout[] }) {
  const [video, setVideo] = useState<PlayingVideo | null>(null);
  return (
    <div className="space-y-6">
      {workouts.map((w) => (
        <section key={w.id} aria-label={w.name}>
          <h2 className="text-lg font-semibold">{w.name}</h2>
          {w.notes && <p className="text-sm text-muted">{w.notes}</p>}
          <ol className="mt-3 space-y-3">
            {w.exercises.map((ex) => (
              <li key={ex.id} className={`${cardCls} flex gap-3 p-3 sm:p-4`}>
                <ExerciseCover
                  name={ex.name}
                  videoUrl={ex.videoUrl}
                  imageUrl={ex.imageUrl}
                  onPlay={() => setVideo({ name: ex.name, url: ex.videoUrl!, detail: ex.group ?? undefined })}
                />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold leading-snug">{ex.name}</p>
                  <p className={`mt-1 text-lg leading-none text-brand-ink ${displayNumberCls}`}>{ex.prescription}</p>
                  <p className="mt-1 text-xs text-muted">{[ex.group, ...ex.details].filter(Boolean).join(" · ")}</p>
                  {ex.technique && (
                    <p className="mt-2 rounded-xl bg-brand-soft px-3 py-2 text-xs">
                      <strong className="text-brand-ink">Técnica:</strong> {ex.technique}
                    </p>
                  )}
                  {ex.notes && <p className="mt-2 text-xs text-soft">Obs.: {ex.notes}</p>}
                  {ex.setNotes.map((n) => (
                    <p key={n.set} className="mt-1 text-xs text-soft">
                      Série {n.set}: {n.text}
                    </p>
                  ))}
                </div>
              </li>
            ))}
          </ol>
        </section>
      ))}
      <VideoSheet video={video} onClose={() => setVideo(null)} />
    </div>
  );
}
