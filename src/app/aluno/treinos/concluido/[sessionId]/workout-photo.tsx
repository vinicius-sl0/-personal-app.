"use client";

import { useState } from "react";
import { Camera } from "lucide-react";
import { PhotoCamera } from "@/components/photo/photo-camera";
import type { SessionSummary } from "@/lib/session-summary";
import { btnPrimaryCls } from "@/lib/ui";

export function WorkoutPhoto({ summary }: { summary: SessionSummary }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)} className={btnPrimaryCls}>
        <Camera aria-hidden className="size-5" /> Tirar foto do treino
      </button>
      <p className="mt-2 text-center text-xs text-muted">A foto sai com o resumo do treino e fica só no seu celular. Você escolhe se quer compartilhar.</p>
      {open && <PhotoCamera summary={summary} onClose={() => setOpen(false)} />}
    </div>
  );
}
