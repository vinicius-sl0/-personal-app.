"use client";

import { useId, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { categoryLabel, normText, type FoodRow } from "@/lib/nutrition";
import { inputCls } from "@/lib/ui";

const MAX_RESULTS = 8;

// Campo para escolher um alimento da tabela DIGITANDO o nome (com 200+ alimentos a lista
// de seleção fica inviável). Sem acento/maiúscula: "feijao" acha "Feijão". Teclado: ↑ ↓ Enter Esc.
// Envia o id escolhido no campo escondido `name`.
export default function FoodCombobox({
  foods,
  value,
  onChange,
  name = "food_id",
}: {
  foods: FoodRow[];
  value: string;
  onChange: (id: string) => void;
  name?: string;
}) {
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const selected = foods.find((f) => f.id === value) ?? null;
  const [query, setQuery] = useState(selected?.name ?? "");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const results = useMemo(() => {
    const words = normText(query).split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const scored = foods
      .map((f) => ({ f, n: normText(f.name) }))
      .filter(({ n }) => words.every((w) => n.includes(w)))
      // começa com o que foi digitado vem primeiro
      .sort((a, b) => Number(b.n.startsWith(words[0])) - Number(a.n.startsWith(words[0])) || a.n.localeCompare(b.n));
    return scored.slice(0, MAX_RESULTS).map((x) => x.f);
  }, [foods, query]);

  const showList = open && query.trim() !== "" && !selected;

  function choose(f: FoodRow) {
    onChange(f.id);
    setQuery(f.name);
    setOpen(false);
  }

  function clear() {
    onChange("");
    setQuery("");
    setOpen(false);
    inputRef.current?.focus();
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!showList) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      // Enter escolhe a sugestão em vez de enviar o formulário
      e.preventDefault();
      if (results[active]) choose(results[active]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  return (
    <div className="relative">
      <input type="hidden" name={name} value={value} />
      <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-label="Alimento (digite para buscar)"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && results[active] ? `${listId}-${active}` : undefined}
        autoComplete="off"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
          if (value) onChange(""); // mudou o texto: desfaz a escolha anterior
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
        placeholder="Digite o alimento, ex.: frango"
        className={`${inputCls} !h-11 pl-9 ${query ? "pr-9" : ""}`}
      />
      {query && (
        <button type="button" onClick={clear} aria-label="Limpar alimento" className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted hover:text-strong">
          <X aria-hidden className="size-4" />
        </button>
      )}

      {showList && (
        <ul id={listId} role="listbox" className="absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-xl border border-line bg-card p-1 shadow-lg">
          {results.length === 0 ? (
            <li className="px-3 py-2.5 text-sm text-muted">Nenhum alimento com esse nome. Use “Outro” para incluir sem a tabela.</li>
          ) : (
            results.map((f, i) => (
              <li
                key={f.id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                // mousedown (e não click) para escolher antes de o campo perder o foco
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(f);
                }}
                onMouseEnter={() => setActive(i)}
                className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm ${i === active ? "bg-subtle-strong" : ""}`}
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium text-strong">{f.name}</span>
                  <span className="block text-xs text-muted">{categoryLabel(f.category)}</span>
                </span>
                <span className="shrink-0 text-xs tabular-nums text-muted">{Math.round(f.kcal)} kcal/100 g</span>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
