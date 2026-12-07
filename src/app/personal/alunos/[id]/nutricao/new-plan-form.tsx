"use client";

import { useActionState } from "react";
import { Plus } from "lucide-react";
import { btnPrimaryCls, errorCls, inputCls, labelCls } from "@/lib/ui";
import { createMealPlan, type PlanState } from "./planos/actions";

// Novo planejamento (rascunho). Pode começar copiando as refeições de um anterior — o jeito
// mais rápido de "atualizar" sem mexer no que o aluno está vendo.
export default function NewPlanForm({ studentId, plans }: { studentId: string; plans: { id: string; title: string }[] }) {
  const [state, action, pending] = useActionState<PlanState, FormData>(createMealPlan, {});
  return (
    <form action={action} className="space-y-3" noValidate>
      <input type="hidden" name="student_id" value={studentId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1.5">
          <span className={labelCls}>Nome</span>
          <input name="title" maxLength={120} placeholder="Ex.: Orientações de dezembro" className={inputCls} />
        </label>
        {plans.length > 0 && (
          <label className="space-y-1.5">
            <span className={labelCls}>Começar a partir de</span>
            <select name="copy_from" defaultValue="" className={inputCls}>
              <option value="">Em branco</option>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  Cópia de “{p.title}”
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {state.error && (
        <p role="alert" className={errorCls}>
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending} className={`${btnPrimaryCls} !h-11 !w-auto px-5 text-sm`}>
        <Plus aria-hidden className="size-4" /> {pending ? "Criando..." : "Criar rascunho"}
      </button>
    </form>
  );
}
