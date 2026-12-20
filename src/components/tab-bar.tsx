"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import { MessagesDot } from "@/components/notification-badges";

export type Tab = { label: string; href: string; Icon: LucideIcon; messagesDot?: boolean };

// Abas fixas no rodapé (celular/tablet). Sem animação de movimento de propósito: é tocada o dia todo.
// A altura vem de --tabbar, definida no app-shell: quem fica preso ao rodapé usa a mesma variável.
export function TabBar({ tabs, homeHref }: { tabs: Tab[]; homeHref: string }) {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Abas principais"
      className="fixed inset-x-0 bottom-0 z-30 h-[var(--tabbar)] border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
    >
      <ul className="mx-auto flex h-full max-w-lg">
        {tabs.map(({ label, href, Icon, messagesDot }) => {
          // O Início só acende na própria página: todos os endereços começam com ele.
          const on = pathname === href || (href !== homeHref && pathname.startsWith(`${href}/`));
          return (
            <li key={href} className="min-w-0 flex-1">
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
                  {messagesDot && (
                    <span className="absolute -right-1.5 -top-1 flex">
                      <MessagesDot />
                    </span>
                  )}
                </span>
                <span className="max-w-full truncate">{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
