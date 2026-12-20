"use client";

import { Fragment } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import { MessagesDot } from "@/components/notification-badges";
import { PhotoTab } from "@/components/photo/photo-tab";

export type Tab = {
  label: string;
  href: string;
  Icon: LucideIcon;
  count?: number; // pendências (ex.: feedbacks sem resposta)
  messagesDot?: boolean;
  suffix?: string; // também acende em endereços com este final (ex.: a conversa dentro do perfil do aluno)
};

// Abas fixas no rodapé (celular/tablet). Sem animação de movimento de propósito: é tocada o dia todo.
// A altura vem de --tabbar, definida no app-shell: quem fica preso ao rodapé usa a mesma variável.
// `photo`: botão da câmera no centro (aluno).
export function TabBar({ tabs, homeHref, photo = false }: { tabs: Tab[]; homeHref: string; photo?: boolean }) {
  const pathname = usePathname();
  // O Início só acende na própria página: todos os endereços começam com ele.
  const active =
    tabs.find((t) => t.suffix && pathname.endsWith(t.suffix)) ??
    tabs.find((t) => pathname === t.href || (t.href !== homeHref && pathname.startsWith(`${t.href}/`)));
  return (
    <nav
      aria-label="Abas principais"
      className="fixed inset-x-0 bottom-0 z-30 h-[var(--tabbar)] border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
    >
      <ul className="mx-auto flex h-full max-w-lg">
        {tabs.map(({ label, href, Icon, count, messagesDot }, i) => {
          const on = href === active?.href;
          return (
            <Fragment key={href}>
              {photo && i === Math.floor(tabs.length / 2) && (
                <li className="min-w-0 flex-1">
                  <PhotoTab />
                </li>
              )}
              <li className="min-w-0 flex-1">
                <Link
                  href={href}
                  aria-current={on ? "page" : undefined}
                  className={`relative flex h-full select-none flex-col items-center justify-center gap-0.5 text-[11px] font-medium leading-4 outline-offset-[-3px]! transition-[color,scale] duration-150 [-webkit-touch-callout:none] active:scale-[0.97] ${
                    on ? "text-brand-ink" : "text-muted hover:text-ink"
                  }`}
                >
                  {on && <span aria-hidden className="absolute inset-x-5 top-0 h-0.5 rounded-full bg-brand" />}
                  <span className="relative">
                    <Icon aria-hidden className="size-[22px]" strokeWidth={on ? 2.4 : 2} />
                    {!!count && (
                      <span
                        aria-label={`${count} pendente(s)`}
                        className="absolute -top-1.5 left-3.5 min-w-4 rounded-full bg-brand px-1 text-center text-[10px] font-bold leading-4 text-brand-contrast"
                      >
                        {count > 99 ? "99+" : count}
                      </span>
                    )}
                    {messagesDot && (
                      <span className="absolute -right-1.5 -top-1 flex">
                        <MessagesDot />
                      </span>
                    )}
                  </span>
                  <span className="max-w-full truncate">{label}</span>
                </Link>
              </li>
            </Fragment>
          );
        })}
      </ul>
    </nav>
  );
}
