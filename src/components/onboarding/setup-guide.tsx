"use client";

import { useEffect, useState } from "react";
import { btnPrimaryCls, cardCls } from "@/lib/ui";
import type { OnboardingStep } from "@/lib/onboarding";
import { askHint, askSkip } from "./onboarding-bar";

// Cartão "Guia de configuração" no topo do painel.
export function SetupGuide({ steps }: { steps: OnboardingStep[] }) {
  const done = steps.filter((s) => s.done).length;
  const current = steps.findIndex((s) => !s.done);
  const [shown, setShown] = useState(0); // começa vazia para a barra crescer até o valor
  useEffect(() => {
    const raf = requestAnimationFrame(() => setShown(done));
    return () => cancelAnimationFrame(raf);
  }, [done]);

  return (
    <section aria-label="Guia de configuração" className={`${cardCls} mb-6 p-4 sm:p-5`}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-semibold">Guia de configuração</h2>
        <p className="text-sm tabular-nums text-muted">
          {done}/{steps.length} passos
        </p>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-subtle-strong">
        <div className="h-full origin-left rounded-full bg-brand transition-transform duration-[600ms] ease-out" style={{ transform: `scaleX(${shown / steps.length})` }} />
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
                  <path d="M5 13l4 4L19 7" strokeDasharray={24} className="animate-[draw-check_400ms_ease-out_both]" />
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
                  <button type="button" onClick={askHint} className={`${btnPrimaryCls} mt-3 !h-10 !w-auto px-5 text-sm`}>
                    Continuar
                  </button>
                </>
              )}
            </div>
          </li>
        ))}
      </ol>
      <button type="button" onClick={askSkip} className="mt-4 text-sm text-muted underline-offset-2 hover:text-ink hover:underline">
        Pular configuração
      </button>
    </section>
  );
}
