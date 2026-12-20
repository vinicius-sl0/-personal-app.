"use client";

import { useEffect, useState } from "react";
import { btnPrimaryCls, cardCls } from "@/lib/ui";
import type { OnboardingStep } from "@/lib/onboarding";
import { askHint, askSkip, OPENING } from "./onboarding-bar";

// Passos já mostrados como feitos nesta visita ao app. Só o que foi concluído depois disso anima;
// ao voltar ao painel sem novidade, o cartão aparece pronto. (Gravado só no navegador.)
let shownDone: string[] | null = null;

// Cartão "Guia de configuração" no topo do painel.
export function SetupGuide({ steps }: { steps: OnboardingStep[] }) {
  const done = steps.filter((s) => s.done).length;
  const current = steps.findIndex((s) => !s.done);
  const [before] = useState(() => shownDone ?? steps.filter((s) => s.done).map((s) => s.key as string));
  const [shown, setShown] = useState(before.length); // a barra cresce do valor anterior até o atual
  const [opening, setOpening] = useState(false); // a barra do topo está abrindo a tela do passo
  useEffect(() => {
    // Dois quadros: o valor anterior precisa ser desenhado antes de mudar.
    let raf = requestAnimationFrame(() => {
      raf = requestAnimationFrame(() => setShown(done));
    });
    return () => cancelAnimationFrame(raf);
  }, [done]);
  useEffect(() => {
    shownDone = steps.filter((s) => s.done).map((s) => s.key);
  }, [steps]);
  useEffect(() => {
    const onOpening = (e: Event) => setOpening((e as CustomEvent<boolean>).detail);
    window.addEventListener(OPENING, onOpening);
    return () => window.removeEventListener(OPENING, onOpening);
  }, []);

  return (
    <section aria-label="Guia de configuração" className={`${cardCls} mb-6 p-4 sm:p-5`}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-semibold">Guia de configuração</h2>
        <p className="text-sm tabular-nums text-muted">
          {done}/{steps.length} passos
        </p>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-subtle-strong">
        <div
          className="h-full rounded-full bg-brand transition-transform duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]"
          style={{ transform: `translateX(${(shown / steps.length - 1) * 100}%)` }}
        />
      </div>
      <ol className="mt-4 space-y-3">
        {steps.map((s, i) => (
          <li key={s.key} className="flex items-start gap-3">
            <span
              aria-hidden
              className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border text-xs font-semibold ${
                s.done ? "border-brand bg-brand text-brand-contrast" : i === current ? "border-brand text-brand-ink" : "border-line-strong text-muted"
              }`}
            >
              {s.done ? (
                <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 13l4 4L19 7" strokeDasharray={24} className={before.includes(s.key) ? undefined : "animate-[draw-check_300ms_cubic-bezier(0.23,1,0.32,1)_both]"} />
                </svg>
              ) : (
                i + 1
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className={s.done ? "text-muted line-through" : i === current ? "font-medium" : "text-soft"}>
                {s.label}
                {s.done && <span className="sr-only"> (concluído)</span>}
              </p>
              {i === current && (
                <>
                  <p className="mt-0.5 text-sm text-muted">{s.description}</p>
                  <button type="button" onClick={askHint} disabled={opening} className={`${btnPrimaryCls} mt-3 !h-11 !w-auto px-5 text-sm`}>
                    {opening ? "Abrindo…" : "Continuar"}
                  </button>
                </>
              )}
            </div>
          </li>
        ))}
      </ol>
      <button type="button" onClick={askSkip} className="-mb-2 mt-2 h-11 text-sm text-muted underline-offset-2 transition-[color,scale] duration-150 hover:text-ink hover:underline active:scale-[0.97]">
        Pular configuração
      </button>
    </section>
  );
}
