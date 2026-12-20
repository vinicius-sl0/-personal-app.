"use client";

import { useLayoutEffect, useRef } from "react";

const STORAGE = "metas-comemoradas"; // só identificadores de metas, nenhum dado do aluno
const PAGE_IN_MS = 800; // deixa a animação de entrada da página terminar primeiro

function readSeen(): string[] | null {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(STORAGE) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return null; // sem armazenamento: melhor não comemorar do que repetir a cada visita
  }
}

// Comemora uma meta batida UMA vez por aparelho, quando ela aparece na tela. O servidor já manda o
// estado final; aqui só ligamos data-goal="espera" → "toca" (estilos em globals.css, "Meta batida").
export function GoalReached({ goalKey, order, children }: { goalKey: string; order: number; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    const seen = readSeen();
    if (!el || !seen || seen.includes(goalKey)) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const mounted = performance.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    el.dataset.goal = "espera";
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        const wait = Math.max(150, PAGE_IN_MS - (performance.now() - mounted)) + order * 70;
        timer = setTimeout(() => {
          el.dataset.goal = "toca";
          try {
            localStorage.setItem(STORAGE, JSON.stringify([...(readSeen() ?? []), goalKey].slice(-100)));
          } catch {}
        }, wait);
      },
      { threshold: 1, rootMargin: "0px 0px -10% 0px" },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
      delete el.dataset.goal;
    };
  }, [goalKey, order]);

  return <div ref={ref}>{children}</div>;
}
