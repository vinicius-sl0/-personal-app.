"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { Archive, ArchiveRestore, Pencil, Plus, Trash2 } from "lucide-react";
import { FOOD_CATEGORIES, type FoodRow } from "@/lib/nutrition";
import { btnGhostCls, btnPrimaryCls, errorCls, inputCls, labelCls } from "@/lib/ui";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import FoodTable from "@/components/nutrition/food-table";
import { deleteFood, saveFood, setFoodArchived, type FoodFormState } from "./actions";

const dec = (n: number) => String(n).replace(".", ",");

// Tabela de alimentos do Personal: cadastrar, editar, arquivar e excluir. Erros sempre na tela.
export default function FoodManager({ foods }: { foods: FoodRow[] }) {
  const toast = useToast();
  const [editing, setEditing] = useState<FoodRow | "novo" | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [rowError, setRowError] = useState<string | null>(null);
  const [busy, start] = useTransition();

  const visible = showArchived ? foods : foods.filter((f) => !f.is_archived);
  const archivedCount = foods.filter((f) => f.is_archived).length;

  const run = (fn: () => Promise<FoodFormState>, okMsg: string) => {
    setRowError(null);
    start(async () => {
      const res = await fn();
      if (res.error) setRowError(res.error);
      else toast.success(okMsg);
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={() => setEditing("novo")} className={`${btnPrimaryCls} !h-11 !w-auto px-5 text-sm`}>
          <Plus aria-hidden className="size-4" /> Novo alimento
        </button>
        {archivedCount > 0 && (
          <label className="flex cursor-pointer items-center gap-2 text-sm text-soft">
            <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} className="size-4 accent-[var(--brand)]" />
            Mostrar arquivados ({archivedCount})
          </label>
        )}
      </div>

      {rowError && (
        <p role="alert" className={errorCls}>
          {rowError}
        </p>
      )}

      <FoodTable
        foods={visible}
        emptyText="Nenhum alimento ainda. Cadastre os alimentos que você usa nas orientações, com os valores por 100 g."
        renderActions={(f) => (
          <div className="flex justify-end gap-0.5">
            <button type="button" onClick={() => setEditing(f)} aria-label={`Editar ${f.name}`} className={`${btnGhostCls} !h-8 !px-2`}>
              <Pencil aria-hidden className="size-4" />
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => run(() => setFoodArchived({ id: f.id, archived: !f.is_archived }), f.is_archived ? "Alimento reativado" : "Alimento arquivado")}
              aria-label={f.is_archived ? `Reativar ${f.name}` : `Arquivar ${f.name}`}
              title={f.is_archived ? "Reativar" : "Arquivar (some da lista de escolha)"}
              className={`${btnGhostCls} !h-8 !px-2`}
            >
              {f.is_archived ? <ArchiveRestore aria-hidden className="size-4" /> : <Archive aria-hidden className="size-4" />}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (confirm(`Excluir “${f.name}”? As refeições que já usam este alimento continuam com os valores salvos.`)) run(() => deleteFood({ id: f.id }), "Alimento excluído");
              }}
              aria-label={`Excluir ${f.name}`}
              className={`${btnGhostCls} !h-8 !px-2 text-red-600 dark:text-red-400`}
            >
              <Trash2 aria-hidden className="size-4" />
            </button>
          </div>
        )}
      />

      {editing && <FoodFormModal food={editing === "novo" ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function FoodFormModal({ food, onClose }: { food: FoodRow | null; onClose: () => void }) {
  const toast = useToast();
  const [state, action, pending] = useActionState<FoodFormState, FormData>(saveFood, {});
  useEffect(() => {
    if (state.ok) {
      toast.success(food ? "Alimento atualizado" : "Alimento cadastrado");
      onClose();
    }
  }, [state, food, onClose, toast]);

  const field = (name: string, label: string, value: number | undefined, unit: string) => (
    <label className="space-y-1.5">
      <span className={labelCls}>
        {label} <span className="font-normal text-muted">({unit})</span>
      </span>
      <input name={name} inputMode="decimal" defaultValue={value !== undefined ? dec(value) : ""} placeholder="0" className={inputCls} />
    </label>
  );

  return (
    <Modal open onClose={onClose} title={food ? "Editar alimento" : "Novo alimento"}>
      <form action={action} className="space-y-4" noValidate>
        {food && <input type="hidden" name="id" value={food.id} />}
        <label className="block space-y-1.5">
          <span className={labelCls}>Nome</span>
          <input name="name" required maxLength={80} defaultValue={food?.name} placeholder="Ex.: Frango grelhado" className={inputCls} data-autofocus />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1.5">
            <span className={labelCls}>Grupo</span>
            <select name="category" defaultValue={food?.category ?? "proteinas"} className={inputCls}>
              {FOOD_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1.5">
            <span className={labelCls}>
              Medida caseira <span className="font-normal text-muted">(opcional)</span>
            </span>
            <input name="household" maxLength={60} defaultValue={food?.household ?? ""} placeholder="Ex.: 1 ovo ≈ 50 g" className={inputCls} />
          </label>
        </div>
        <p className="text-sm text-soft">Valores para <strong>100 g</strong> do alimento (como está na tabela nutricional ou na TACO).</p>
        <div className="grid grid-cols-2 gap-4">
          {field("kcal", "Calorias", food?.kcal, "kcal")}
          {field("protein_g", "Proteína", food?.protein_g, "g")}
          {field("carb_g", "Carboidrato", food?.carb_g, "g")}
          {field("fat_g", "Gordura", food?.fat_g, "g")}
        </div>
        {state.error && (
          <p role="alert" className={errorCls}>
            {state.error}
          </p>
        )}
        <button type="submit" disabled={pending} className={btnPrimaryCls}>
          {pending ? "Salvando..." : food ? "Salvar alterações" : "Cadastrar alimento"}
        </button>
      </form>
    </Modal>
  );
}
