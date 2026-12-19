"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { inputCls } from "@/lib/ui";

// Busca + chips de grupo muscular, usados na Biblioteca e no "Adicionar exercício" do editor.
export type CatalogItem = { id: string; name: string; muscle_group: string | null; equipment: string | null };

const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function useCatalog<T extends CatalogItem>(items: T[], initial: { q?: string; group?: string; equip?: string } = {}) {
  const [q, setQ] = useState(initial.q ?? "");
  const [group, setGroup] = useState(initial.group ?? "");
  const [equip, setEquip] = useState(initial.equip ?? "");
  const term = useDeferredValue(q); // a digitação nunca trava: a lista alcança logo depois

  const groups = useMemo(() => {
    const count = new Map<string, number>();
    for (const e of items) if (e.muscle_group) count.set(e.muscle_group, (count.get(e.muscle_group) ?? 0) + 1);
    return [...count].sort((a, b) => a[0].localeCompare(b[0], "pt-BR"));
  }, [items]);
  const equipments = useMemo(
    () => [...new Set(items.map((e) => e.equipment).filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b, "pt-BR")),
    [items],
  );
  const list = useMemo(() => {
    const words = norm(term).split(/\s+/).filter(Boolean);
    return items.filter((e) => {
      if (group && e.muscle_group !== group) return false;
      if (equip && e.equipment !== equip) return false;
      const name = norm(e.name);
      return words.every((w) => name.includes(w));
    });
  }, [items, term, group, equip]);

  return { total: items.length, q, setQ, group, setGroup, equip, setEquip, groups, equipments, list, stale: term !== q };
}

export function CatalogFilters({ catalog: c }: { catalog: ReturnType<typeof useCatalog> }) {
  const chip = (value: string, label: string, n: number) => (
    <button
      key={value || "todos"}
      type="button"
      aria-pressed={c.group === value}
      onClick={(e) => {
        c.setGroup(value);
        // Centraliza o chip mexendo só na faixa dele (scrollIntoView rolaria a página junto).
        const el = e.currentTarget;
        const row = el.parentElement;
        row?.scrollTo({ left: el.offsetLeft - (row.clientWidth - el.offsetWidth) / 2, behavior: "smooth" });
      }}
      className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors duration-150 ${
        c.group === value ? "border-brand bg-brand-soft text-ink" : "border-line bg-card text-soft hover:border-line-strong"
      }`}
    >
      {label}
      <span className="text-xs tabular-nums text-muted">{n}</span>
    </button>
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row">
        <label className="relative flex-1">
          <span className="sr-only">Buscar exercício</span>
          <Search aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={c.q}
            onChange={(e) => c.setQ(e.target.value)}
            placeholder={`Buscar entre ${c.total} exercícios`}
            className={`${inputCls} pl-10`}
          />
        </label>
        <select value={c.equip} onChange={(e) => c.setEquip(e.target.value)} aria-label="Equipamento" className={`${inputCls} sm:!w-56`}>
          <option value="">Todos os equipamentos</option>
          {c.equipments.map((e) => (
            <option key={e} value={e}>
              {e}
            </option>
          ))}
        </select>
      </div>
      <div role="group" aria-label="Filtrar por grupo muscular" className="relative flex gap-2 overflow-x-auto pb-1">
        {chip("", "Todos", c.total)}
        {c.groups.map(([name, n]) => chip(name, name, n))}
      </div>
      <p className="text-sm text-muted" aria-live="polite">
        {c.list.length} {c.list.length === 1 ? "exercício" : "exercícios"}
        {c.group && ` em ${c.group}`}
      </p>
    </div>
  );
}

// Entrada em cascata dos primeiros itens ao trocar de filtro.
export const staggerStyle = (i: number): React.CSSProperties | undefined => (i < 10 ? { animationDelay: `${i * 20}ms` } : undefined);
export const staggerCls = (i: number) => (i < 10 ? "animate-slide-up" : "");
