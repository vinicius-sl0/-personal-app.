"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";

const PAD = 4;
const SEARCHING_MS = 300; // a partir daqui a barra avisa "Procurando…"
const WAIT_MS = 3000; // página já carregada e nada do alvo: desiste
const MAX_WAIT_MS = 10000; // limite com a página ainda no esqueleto de "carregando"
const STILL_MS = 100; // alvo parado por este tempo: mostra o balão
const EXIT_MS = 150; // igual ao --animate-fade-out do globals.css

// O mesmo alvo pode existir mais de uma vez na página: vale o primeiro visível.
function findTarget(name: string) {
  return [...document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`)].find((el) => el.getClientRects().length > 0) ?? null;
}

const FOCUSABLE = "a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)";
function focusables(el: HTMLElement | null) {
  if (!el) return [];
  return el.matches(FOCUSABLE) ? [el] : [...el.querySelectorAll<HTMLElement>(FOCUSABLE)];
}

type Box = { top: number; left: number; width: number; height: number; radius: number };

// Escurece a tela, recorta o elemento [data-tour=target] e mostra um balão. Só o alvo é clicável;
// tocar fora, no X ou Esc fecha. Se o alvo ainda não está na tela (página carregando), espera por ele.
export function Spotlight({
  target,
  text,
  onClose,
  onMissing,
  onSearching,
}: {
  target: string;
  text: string;
  onClose: () => void;
  onMissing: () => void;
  onSearching: (searching: boolean) => void;
}) {
  const [box, setBox] = useState<Box | null>(null);
  const [settled, setSettled] = useState(false); // o alvo parou de se mexer: pode mostrar o balão
  const [leaving, setLeaving] = useState(false);
  const element = useRef<HTMLElement | null>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const callbacks = useRef({ onClose, onMissing, onSearching });
  useEffect(() => {
    callbacks.current = { onClose, onMissing, onSearching };
  });

  useEffect(() => {
    if (leaving) return;
    let raf = 0;
    const started = performance.now();
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let previous = "";
    let movedAt = started;
    let searching = false;
    const setSearching = (on: boolean) => {
      if (searching === on) return;
      searching = on;
      callbacks.current.onSearching(on);
    };

    // Um laço por quadro acompanha rolagem, giro da tela e a animação de entrada da página.
    const tick = () => {
      const now = performance.now();
      let el = element.current;
      if (!el?.isConnected) {
        el = element.current = findTarget(target);
        if (el) {
          setSearching(false);
          el.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "center" });
        } else {
          const waited = now - started;
          const loading = document.querySelector("#conteudo .skeleton") !== null;
          if (waited > (loading ? MAX_WAIT_MS : WAIT_MS)) return callbacks.current.onMissing();
          if (waited > SEARCHING_MS) setSearching(true);
        }
      }
      if (el) {
        const r = el.getBoundingClientRect();
        const next = { top: r.top, left: r.left, width: r.width, height: r.height, radius: parseFloat(getComputedStyle(el).borderRadius) || 10 };
        const signature = JSON.stringify(next);
        if (signature !== previous) {
          previous = signature;
          movedAt = now;
          setBox(next);
        } else if (now - movedAt > STILL_MS) {
          setSettled(true);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    // Tocar no alvo faz o que ele já fazia e encerra a dica.
    const onClick = (e: MouseEvent) => {
      if (element.current?.contains(e.target as Node)) setLeaving(true);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return setLeaving(true);
      if (e.key !== "Tab" || !element.current) return;
      // O Tab circula só entre o alvo e o X do balão, nunca atrás da área escura.
      const items = [...focusables(element.current), ...(closeButton.current ? [closeButton.current] : [])];
      if (!items.length) return;
      e.preventDefault();
      const at = items.indexOf(document.activeElement as HTMLElement);
      const next = e.shiftKey ? (at <= 0 ? items.length - 1 : at - 1) : (at + 1) % items.length;
      items[next].focus();
    };
    document.addEventListener("click", onClick, true);
    document.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(raf);
      setSearching(false);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [target, leaving]);

  useEffect(() => {
    if (settled) focusables(element.current)[0]?.focus({ preventScroll: true });
  }, [settled]);

  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(() => callbacks.current.onClose(), EXIT_MS);
    return () => clearTimeout(t);
  }, [leaving]);

  if (!box) return null;

  const close = () => setLeaving(true);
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
      {/* Quatro faixas em volta do alvo seguram os toques no resto da tela; tocar nelas fecha a dica. */}
      {!leaving && (
        <div aria-hidden onClick={close}>
          <div className={`${blocker} inset-x-0 top-0`} style={{ height: Math.max(0, t) }} />
          <div className={`${blocker} inset-x-0 bottom-0`} style={{ top: t + h }} />
          <div className={`${blocker} left-0`} style={{ top: t, height: h, width: Math.max(0, l) }} />
          <div className={`${blocker} right-0`} style={{ top: t, height: h, left: l + w }} />
        </div>
      )}

      <div
        aria-hidden
        className={`pointer-events-none fixed z-[80] ${leaving ? "animate-fade-out" : "animate-fade-in"}`}
        style={{ top: t, left: l, width: w, height: h, borderRadius: box.radius + PAD, boxShadow: "0 0 0 9999px rgb(0 0 0 / 0.6)" }}
      >
        <span className="absolute inset-0 animate-[spotlight-pulse_1.6s_ease-in-out_3] rounded-[inherit] border-2 border-white" />
      </div>

      {settled && (
        <div
          role="dialog"
          aria-label="Dica"
          className={`fixed z-[81] rounded-2xl border border-line-strong bg-card p-4 text-sm text-ink shadow-2xl ${
            leaving ? "pointer-events-none animate-fade-out" : below ? "animate-slide-down" : "animate-slide-up"
          }`}
          style={{ width: bubbleW, left: bubbleLeft, ...(below ? { top: t + h + 12 } : { bottom: window.innerHeight - t + 12 }) }}
        >
          <div className="flex items-start justify-between gap-3">
            <p className="font-display font-semibold">Toque aqui</p>
            <button
              ref={closeButton}
              type="button"
              onClick={close}
              aria-label="Fechar a dica"
              className="-mb-5 -mr-3 -mt-3 grid size-11 shrink-0 place-items-center rounded-lg text-muted transition-[color,scale] duration-150 hover:text-ink active:scale-[0.97]"
            >
              <X aria-hidden className="size-4" />
            </button>
          </div>
          <p className="mt-1 pr-6 text-soft">{text}</p>
        </div>
      )}
    </>
  );
}
