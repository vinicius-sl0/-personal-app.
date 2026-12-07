"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { categoryLabel, FOOD_CATEGORIES, fmtG, macrosFor, type FoodCategory, type FoodRow } from "@/lib/nutrition";
import { inputCls, segBtnCls, segGroupCls } from "@/lib/ui";

const PORTIONS = [60, 100, 150] as const;
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Tabela de alimentos com busca, filtro por grupo e ajuste de porção (valores recalculados na hora).
// O Personal usa com ações por linha (renderActions); o aluno vê só para consulta/substituições.
export default function FoodTable({
  foods,
  renderActions,
  emptyText = "Nenhum alimento cadastrado ainda.",
}: {
  foods: FoodRow[];
  renderActions?: (f: FoodRow) => React.ReactNode;
  emptyText?: string;
}) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<FoodCategory | "todos">("todos");
  const [portion, setPortion] = useState<number>(100);

  const usedCats = useMemo(() => FOOD_CATEGORIES.filter((c) => foods.some((f) => f.category === c.value)), [foods]);
  const list = useMemo(() => {
    const nq = norm(q.trim());
    return foods
      .filter((f) => (cat === "todos" || f.category === cat) && (!nq || norm(f.name).includes(nq)))
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  }, [foods, q, cat]);

  if (foods.length === 0) return <p className="text-sm text-muted">{emptyText}</p>;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <label className="relative flex-1">
          <span className="sr-only">Buscar alimento</span>
          <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar alimento" className={`${inputCls} !h-11 pl-9`} />
        </label>
        <label className="sm:w-48">
          <span className="sr-only">Grupo</span>
          <select value={cat} onChange={(e) => setCat(e.target.value as FoodCategory | "todos")} className={`${inputCls} !h-11`}>
            <option value="todos">Todos os grupos</option>
            {usedCats.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm font-medium text-strong">Porção</span>
        <div role="group" aria-label="Porção" className={`${segGroupCls} w-full max-w-xs`}>
          {PORTIONS.map((p) => (
            <button key={p} type="button" aria-pressed={portion === p} onClick={() => setPortion(p)} className={segBtnCls(portion === p)}>
              {p} g
            </button>
          ))}
        </div>
      </div>

      <div className="-mx-4 overflow-x-auto sm:mx-0">
        <table className="w-full min-w-[560px] text-sm">
          <thead>
            <tr className="border-b border-line bg-subtle/50 text-left text-xs text-muted">
              <th className="py-2.5 pl-4 pr-3 font-medium">Alimento</th>
              <th className="py-2.5 pr-3 text-right font-medium">Calorias</th>
              <th className="py-2.5 pr-3 text-right font-medium">Proteína</th>
              <th className="py-2.5 pr-3 text-right font-medium">Carboidrato</th>
              <th className="py-2.5 pr-4 text-right font-medium">Gordura</th>
              {renderActions && <th className="py-2.5 pr-4 font-medium"><span className="sr-only">Ações</span></th>}
            </tr>
          </thead>
          <tbody>
            {list.map((f) => {
              const m = macrosFor(f, portion);
              return (
                <tr key={f.id} className={`border-b border-line last:border-0 ${f.is_archived ? "opacity-60" : ""}`}>
                  <td className="py-3 pl-4 pr-3">
                    <span className="font-medium">{f.name}</span>
                    <span className="block text-xs text-muted">
                      {categoryLabel(f.category)}
                      {f.household && ` · ${f.household}`}
                      {f.is_archived && " · arquivado"}
                    </span>
                  </td>
                  <td className="py-3 pr-3 text-right tabular-nums">{Math.round(m.kcal)} kcal</td>
                  <td className="py-3 pr-3 text-right tabular-nums text-brand-ink">{fmtG(m.protein_g)}</td>
                  <td className="py-3 pr-3 text-right tabular-nums">{fmtG(m.carb_g)}</td>
                  <td className="py-3 pr-4 text-right tabular-nums">{fmtG(m.fat_g)}</td>
                  {renderActions && <td className="py-3 pr-4 text-right">{renderActions(f)}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
        {list.length === 0 && <p className="px-4 py-6 text-center text-sm text-muted">Nenhum alimento encontrado.</p>}
      </div>
      <p className="text-xs text-muted">Valores aproximados para {portion} g. Podem variar conforme o preparo e a marca do alimento.</p>
    </div>
  );
}
