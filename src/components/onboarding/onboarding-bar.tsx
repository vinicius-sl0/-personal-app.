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

export function OnboardingBar({ steps }: { steps: OnboardingStep[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const current = steps.findIndex((s) => !s.done);
  const step = steps[current];

  const [tour, setTour] = useState<string | null>(null);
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
      <div className="sticky top-16 z-20 border-b border-line bg-card px-4 py-2 text-sm sm:px-6 lg:top-14 lg:px-8">
        {flash ? (
          <p key="feito" role="status" className="flex h-10 animate-toast-in items-center justify-center gap-2 font-semibold">
            <CheckCircle2 aria-hidden className="size-5 text-emerald-600 dark:text-emerald-400" /> {flash}
          </p>
        ) : (
          <div key={step.key} className="flex h-10 animate-fade-in items-center gap-3">
            <span aria-hidden className="hidden gap-1.5 sm:flex">
              {steps.map((s, i) => (
                <span
                  key={s.key}
                  className={`size-2 rounded-full transition duration-[250ms] ${s.done ? "bg-ink" : i === current ? "bg-brand" : "scale-[0.6] bg-line-strong"}`}
                />
              ))}
            </span>
            <p className="min-w-0 flex-1 truncate">
              {navigating ? (
                <span className="text-muted">Preparando destaque…</span>
              ) : (
                <>
                  <strong>
                    Passo {current + 1}/{steps.length}:
                  </strong>{" "}
                  {step.label}
                </>
              )}
            </p>
            <button type="button" onClick={askHint} className="shrink-0 rounded-lg px-2 py-1.5 font-semibold text-brand-ink hover:bg-subtle">
              Mostrar dica
            </button>
            <button type="button" onClick={() => setConfirming(true)} aria-label="Pular o guia" className="grid size-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-subtle hover:text-ink">
              <X aria-hidden className="size-4" />
            </button>
          </div>
        )}
      </div>

      {tour && !navigating && (
        <Spotlight
          key={tour}
          target={tour}
          text={step.hint}
          onClose={() => setTour(null)}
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
