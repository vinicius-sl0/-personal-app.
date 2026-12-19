"use client";

import { useLayoutEffect, useRef } from "react";
import Link from "next/link";

// Abas por link (o endereço guarda a aba escolhida — dá para voltar/compartilhar).
// O fundo laranja desliza da aba anterior para a nova.
export function LinkTabs({
  tabs,
  active,
  label,
}: {
  tabs: { key: string; label: React.ReactNode; href: string }[];
  active: string;
  label: string;
}) {
  const pill = useRef<HTMLSpanElement>(null);
  const last = useRef<{ left: number; width: number } | null>(null);

  useLayoutEffect(() => {
    const link = pill.current?.parentElement;
    if (!pill.current || !link) return;
    const now = { left: link.offsetLeft, width: link.offsetWidth };
    const from = last.current;
    last.current = now;
    if (!from || !now.width || from.left === now.left || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    pill.current.animate(
      [{ transform: `translateX(${from.left - now.left}px) scaleX(${from.width / now.width})` }, { transform: "none" }],
      { duration: 260, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    );
  }, [active]);

  return (
    <nav aria-label={label} className="relative isolate flex gap-1 overflow-x-auto rounded-xl border border-line bg-card p-1">
      {tabs.map((t) => {
        const on = t.key === active;
        return (
          <Link
            key={t.key}
            href={t.href}
            aria-current={on ? "page" : undefined}
            className={`relative flex-1 whitespace-nowrap rounded-lg px-3 py-2 text-center text-sm font-medium transition-colors ${
              on ? "text-brand-contrast" : "text-soft hover:bg-subtle hover:text-ink"
            }`}
          >
            {on && <span ref={pill} aria-hidden className="absolute inset-0 -z-10 origin-left rounded-lg bg-brand shadow-sm" />}
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
