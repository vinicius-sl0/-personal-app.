"use client";

import { useEffect, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { CheckCircle2, X } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { btnPrimaryCls, btnSecondaryCls } from "@/lib/ui";
import { dismissOnboarding } from "@/lib/onboarding-actions";
import type { OnboardingStep } from "@/lib/onboarding";
import { Spotlight } from "./spotlight";

// O cartão do painel conversa com a barra (que fica no layout) por estes eventos.
const HINT = "guia:dica";
const SKIP = "guia:pular";
export const askHint = () => window.dispatchEvent(new Event(HINT));
export const askSkip = () => window.dispatchEvent(new Event(SKIP));

// A barra avisa o cartão enquanto a tela do passo está abrindo (detail: boolean).
export const OPENING = "guia:abrindo";

const barBtnCls = "h-11 shrink-0 rounded-lg transition-[background-color,color,scale] duration-150 hover:bg-subtle active:scale-[0.97] disabled:opacity-50";

// Fica sempre no layout: quando o guia acaba (steps vira null), guarda os últimos passos para recolher.
export function OnboardingBar({ steps }: { steps: OnboardingStep[] | null }) {
  const [last, setLast] = useState(steps);
  if (steps && steps !== last) setLast(steps);
  const shown = steps ?? last;
  return shown && <GuideBar steps={shown} closing={!steps} />;
}

function GuideBar({ steps, closing }: { steps: OnboardingStep[]; closing: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const current = steps.findIndex((s) => !s.done);
  const step = steps[current];

  const [tour, setTour] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [skipping, startSkip] = useTransition();
  const [navigating, startNavigation] = useTransition();

  // Passo concluído: mostra o "feito" por um instante antes do próximo.
  const [seen, setSeen] = useState(current);
  const [flash, setFlash] = useState<string | null>(null);
  if (seen !== current) {
    setSeen(current);
    if (current > seen) {
      setFlash(steps[current - 1].doneText);
      setTour(null);
    }
  }
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 1800);
    return () => clearTimeout(t);
  }, [flash]);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent(OPENING, { detail: navigating }));
  }, [navigating]);

  useEffect(() => {
    const hint = () => {
      if (pathname !== step.href) startNavigation(() => router.push(step.href));
      setTour(step.target);
    };
    const skip = () => setConfirming(true);
    window.addEventListener(HINT, hint);
    window.addEventListener(SKIP, skip);
    return () => {
      window.removeEventListener(HINT, hint);
      window.removeEventListener(SKIP, skip);
    };
  }, [pathname, router, step.href, step.target]);

  function skip() {
    startSkip(async () => {
      const res = await dismissOnboarding().catch(() => ({ error: "Sem resposta do servidor. Tente de novo." }));
      setConfirming(false);
      if (res.error) toast.error(res.error);
    });
  }

  return (
    <>
      {/* Sem passos a mostrar (concluiu ou pulou), a faixa recolhe em vez de sumir de uma vez. */}
      <div
        inert={closing}
        className={`sticky top-16 z-20 grid transition-[grid-template-rows] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] lg:top-14 ${closing ? "grid-rows-[0fr]" : "grid-rows-[1fr]"}`}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="flex h-14 items-center gap-3 border-b border-line bg-card px-4 text-sm sm:px-6 lg:px-8">
            {/* Fora do trecho que troca: assim a mudança de cor e tamanho das bolinhas aparece. */}
            <span aria-hidden className="hidden shrink-0 gap-1.5 sm:flex">
              {steps.map((s, i) => (
                <span
                  key={s.key}
                  className={`size-2 rounded-full transition-[background-color,scale] duration-[250ms] ease-[cubic-bezier(0.23,1,0.32,1)] ${s.done ? "bg-ink" : i === current ? "bg-brand" : "scale-[0.6] bg-line-strong"}`}
                />
              ))}
            </span>
            {flash ? (
              <p key="feito" role="status" className="flex min-w-0 flex-1 animate-toast-in items-center gap-2 font-semibold">
                <CheckCircle2 aria-hidden className="size-5 shrink-0 text-emerald-600 dark:text-emerald-400" /> {flash}
              </p>
            ) : (
              <p key={step.key} className="min-w-0 flex-1 animate-fade-in truncate">
                {navigating || searching ? (
                  <span role="status" className="text-muted">
                    {navigating ? "Abrindo…" : "Procurando…"}
                  </span>
                ) : (
                  <>
                    <strong>
                      <span className="sr-only">Passo </span>
                      {current + 1}/{steps.length}
                    </strong>{" "}
                    · {step.label}
                  </>
                )}
              </p>
            )}
            <button type="button" onClick={askHint} disabled={navigating} className={`${barBtnCls} px-2 font-semibold text-brand-ink`}>
              <span className="hidden sm:inline">Mostrar dica</span>
              <span className="sm:hidden">Dica</span>
            </button>
            <button type="button" onClick={() => setConfirming(true)} aria-label="Pular o guia" className={`${barBtnCls} -ml-3 -mr-3 grid w-11 place-items-center text-muted hover:text-ink`}>
              <X aria-hidden className="size-4" />
            </button>
          </div>
        </div>
      </div>

      {tour && !navigating && !closing && (
        <Spotlight
          key={tour}
          target={tour}
          text={step.hint}
          onClose={() => setTour(null)}
          onSearching={setSearching}
          onMissing={() => {
            setTour(null);
            toast.info(step.description);
          }}
        />
      )}

      <Modal
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Pular configuração inicial?"
        footer={
          <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={() => setConfirming(false)} className={btnSecondaryCls}>
              Continuar configurando
            </button>
            <button type="button" onClick={skip} disabled={skipping} className={`${btnPrimaryCls} !h-11 px-5 text-sm sm:!w-auto`}>
              {skipping ? "Pulando..." : "Pular"}
            </button>
          </div>
        }
      >
        <p className="text-sm text-soft">
          O passo a passo ajuda você a cadastrar seu primeiro aluno e montar a primeira ficha. Você pode fazer isso sozinho depois, pelo menu.
        </p>
      </Modal>
    </>
  );
}
