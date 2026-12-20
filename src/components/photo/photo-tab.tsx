"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { Camera } from "lucide-react";

// A câmera só é baixada no primeiro toque: a barra aparece em todas as telas.
const PhotoCamera = dynamic(() => import("./photo-camera").then((m) => m.PhotoCamera), { ssr: false });

// Botão central da barra de abas: foto com o monograma e uma frase.
export function PhotoTab() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Tirar foto"
        className="group grid size-full place-items-center outline-offset-[-3px]!"
      >
        <span className="grid size-11 place-items-center rounded-full bg-brand text-brand-contrast transition-[background-color,scale] duration-150 group-hover:bg-brand-hover group-active:scale-95">
          <Camera aria-hidden className="size-[22px]" />
        </span>
      </button>
      {open && <PhotoCamera onClose={() => setOpen(false)} />}
    </>
  );
}
