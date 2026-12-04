"use client";

import { useActionState, useState, useTransition } from "react";
import { Pause, Pencil, Play, Trash2 } from "lucide-react";
import type { GoalProgress } from "@/lib/goals";
import { btnGhostCls, btnPrimaryCls, btnSecondaryCls, errorCls, inputCls, labelCls } from "@/lib/ui";
import { deleteGoal, setGoalActive, updateGoal, type GoalFormState } from "./actions";

// Ações de uma meta (só o Personal): editar, pausar/reativar e excluir. Erro sempre visível.
export default function GoalControls({ goal, studentId }: { goal: GoalProgress; studentId: string }) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const [state, save, saving] = useActionState<GoalFormState, FormData>(async (prev, fd) => {
    const res = await updateGoal(prev, fd);
    if (res.ok) setEditing(false);
    return res;
  }, {});

  const run = (fn: (fd: FormData) => Promise<GoalFormState>, extra: Record<string, string> = {}) => {
    const fd = new FormData();
    fd.set("id", goal.id);
    fd.set("student_id", studentId);
    for (const [k, v] of Object.entries(extra)) fd.set(k, v);
    setError(null);
    start(async () => {
      const res = await fn(fd);
      if (res.error) setError(res.error);
    });
  };

  return (
    <div className="mt-3">
      <div className="flex flex-wrap gap-1">
        <button type="button" onClick={() => setEditing((v) => !v)} aria-expanded={editing} className={`${btnGhostCls} !h-9 text-xs`}>
          <Pencil aria-hidden className="size-3.5" /> Editar
        </button>
        <button type="button" disabled={busy} onClick={() => run(setGoalActive, { active: String(!goal.active) })} className={`${btnGhostCls} !h-9 text-xs`}>
          {goal.active ? <Pause aria-hidden className="size-3.5" /> : <Play aria-hidden className="size-3.5" />}
          {goal.active ? "Pausar (o aluno deixa de ver)" : "Reativar"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            if (confirm(`Excluir a meta “${goal.title}”? Não dá para desfazer.`)) run(deleteGoal);
          }}
          className={`${btnGhostCls} !h-9 text-xs text-red-600 dark:text-red-400`}
        >
          <Trash2 aria-hidden className="size-3.5" /> Excluir
        </button>
      </div>

      {error && (
        <p role="alert" className={`${errorCls} mt-2`}>
          {error}
        </p>
      )}

      {editing && (
        <form action={save} className="mt-3 grid gap-3 rounded-xl border border-line bg-subtle/50 p-3 sm:grid-cols-2" noValidate>
          <input type="hidden" name="id" value={goal.id} />
          <input type="hidden" name="student_id" value={studentId} />
          <div className="space-y-1 sm:col-span-2">
            <label htmlFor={`t-${goal.id}`} className={labelCls}>
              Nome da meta
            </label>
            <input id={`t-${goal.id}`} name="title" defaultValue={goal.title} maxLength={120} className={inputCls} />
          </div>
          <div className="space-y-1">
            <label htmlFor={`a-${goal.id}`} className={labelCls}>
              Alvo{goal.unitLabel && <span className="font-normal text-muted"> ({goal.unitLabel})</span>}
            </label>
            <input id={`a-${goal.id}`} name="target_value" inputMode="decimal" defaultValue={String(goal.target_value).replace(".", ",")} className={inputCls} />
          </div>
          {goal.kind === "manual" && (
            <div className="space-y-1">
              <label htmlFor={`c-${goal.id}`} className={labelCls}>
                Valor atual ({goal.unitLabel})
              </label>
              <input id={`c-${goal.id}`} name="current_value" inputMode="decimal" defaultValue={goal.current_value !== null ? String(goal.current_value).replace(".", ",") : ""} className={inputCls} />
            </div>
          )}
          <div className="space-y-1">
            <label htmlFor={`d-${goal.id}`} className={labelCls}>
              Prazo
            </label>
            <input id={`d-${goal.id}`} name="due_date" type="date" defaultValue={goal.due_date ?? ""} className={inputCls} />
          </div>
          {state.error && (
            <p role="alert" className={`${errorCls} sm:col-span-2`}>
              {state.error}
            </p>
          )}
          <div className="flex gap-2 sm:col-span-2">
            <button type="submit" disabled={saving} className={`${btnPrimaryCls} !h-10 !w-auto px-5 text-sm`}>
              {saving ? "Salvando..." : "Salvar"}
            </button>
            <button type="button" onClick={() => setEditing(false)} className={`${btnSecondaryCls} !h-10`}>
              Cancelar
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
