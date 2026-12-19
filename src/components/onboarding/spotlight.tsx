"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";

const PAD = 4;
const WAIT_MS = 10000;

// O mesmo alvo pode existir mais de uma vez na página: vale o primeiro visível.
function findTarget(name: string) {
  return [...document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`)].find((el) => el.getClientRects().length > 0) ?? null;
}

type Box = { top: number; left: number; width: number; height: number; radius: number };

// Escurece a tela, recorta o elemento [data-tour=target] e mostra um balão. Só o alvo é clicável.
// Se o alvo ainda não está na tela (página carregando), espera por ele.
export function Spotlight({ target, text, onClose, onMissing }: { target: string; text: string; onClose: () => void; onMissing: () => void }) {
  const [box, setBox] = useState<Box | null>(null);
  const callbacks = useRef({ onClose, onMissing });
  useEffect(() => {
    callbacks.current = { onClose, onMissing };
  });

  useEffect(() => {
    let el: HTMLElement | null = null;
    let raf = 0;
    const started = performance.now();
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let previous = "";

    // Um laço por quadro acompanha rolagem, giro da tela e a animação de entrada da página.
    const tick = () => {
      if (!el?.isConnected) {
        el = findTarget(target);
        if (el) el.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "center" });
        else if (performance.now() - started > WAIT_MS) return callbacks.current.onMissing();
      }
      if (el) {
        const r = el.getBoundingClientRect();
        const next = { top: r.top, left: r.left, width: r.width, height: r.height, radius: parseFloat(getComputedStyle(el).borderRadius) || 10 };
        const signature = JSON.stringify(next);
        if (signature !== previous) {
          previous = signature;
          setBox(next);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    // Tocar no alvo faz o que ele já fazia e encerra a dica.
    const onClick = (e: MouseEvent) => el?.contains(e.target as Node) && callbacks.current.onClose();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && callbacks.current.onClose();
    document.addEventListener("click", onClick, true);
    document.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [target]);

  if (!box) return null;

  const t = box.top - PAD;
  const l = box.left - PAD;
  const w = box.width + PAD * 2;
  const h = box.height + PAD * 2;
  const below = t < 170; // sem espaço em cima: balão embaixo
  const bubbleW = Math.min(288, window.innerWidth - 24);
  const bubbleLeft = Math.min(Math.max(12, l + w / 2 - bubbleW / 2), window.innerWidth - bubbleW - 12);
  const blocker = "fixed z-[80]";

  return (
    <>
      {/* Quatro faixas em volta do alvo seguram os toques no resto da tela. */}
      <div className={`${blocker} inset-x-0 top-0`} style={{ height: Math.max(0, t) }} />
      <div className={`${blocker} inset-x-0 bottom-0`} style={{ top: t + h }} />
      <div className={`${blocker} left-0`} style={{ top: t, height: h, width: Math.max(0, l) }} />
      <div className={`${blocker} right-0`} style={{ top: t, height: h, left: l + w }} />

      <div
        aria-hidden
        className="pointer-events-none fixed z-[80] animate-fade-in"
        style={{ top: t, left: l, width: w, height: h, borderRadius: box.radius + PAD, boxShadow: "0 0 0 9999px rgb(0 0 0 / 0.6)" }}
      >
        <span className="absolute inset-0 rounded-[inherit] border-2 border-white animate-[spotlight-pulse_1.6s_ease-in-out_infinite]" />
      </div>

      <div
        role="dialog"
        aria-label="Dica"
        className="fixed z-[81] animate-slide-up rounded-2xl border border-line-strong bg-card p-4 text-sm text-ink shadow-2xl [animation-delay:150ms]"
        style={{ width: bubbleW, left: bubbleLeft, ...(below ? { top: t + h + 12 } : { bottom: window.innerHeight - t + 12 }) }}
      >
        <div className="flex items-start justify-between gap-3">
          <p className="font-display font-semibold">Clique aqui</p>
          <button type="button" onClick={onClose} aria-label="Fechar a dica" className="-m-1 rounded-lg p-1 text-muted hover:text-ink">
            <X aria-hidden className="size-4" />
          </button>
        </div>
        <p className="mt-1 text-soft">{text}</p>
      </div>
    </>
  );
}
