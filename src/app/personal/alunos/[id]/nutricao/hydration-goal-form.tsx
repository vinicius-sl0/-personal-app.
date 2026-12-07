"use client";

import { useActionState, useState, useTransition } from "react";
import { btnGhostCls, btnPrimaryCls, errorCls, inputCls, labelCls, segBtnCls, segGroupCls, successCls } from "@/lib/ui";
import { removeHydrationGoal, setHydrationGoal, type HydrationGoalState } from "./actions";

// Meta diária de água do aluno, em litros ou ml (gravada sempre em ml).
export default function HydrationGoalForm({ studentId, goalMl }: { studentId: string; goalMl: number | null }) {
  const [state, action, pending] = useActionState<HydrationGoalState, FormData>(setHydrationGoal, {});
  const [unit, setUnit] = useState<"l" | "ml">("l");
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [removing, startRemove] = useTransition();
  const initial = goalMl === null ? "" : unit === "l" ? String(goalMl / 1000).replace(".", ",") : String(goalMl);

  return (
    <form action={action} className="space-y-4" noValidate>
      <input type="hidden" name="student_id" value={studentId} />
      <input type="hidden" name="unit" value={unit} />
      <div className="flex flex-wrap items-end gap-3">
        <label className="w-40 space-y-1.5">
          <span className={labelCls}>Meta por dia</span>
          <input key={`${unit}-${goalMl}`} name="goal" inputMode="decimal" defaultValue={initial} placeholder={unit === "l" ? "Ex.: 2,5" : "Ex.: 2500"} className={inputCls} />
        </label>
        <div role="group" aria-label="Unidade" className={segGroupCls}>
          <button type="button" aria-pressed={unit === "l"} onClick={() => setUnit("l")} className={segBtnCls(unit === "l")}>
            litros
          </button>
          <button type="button" aria-pressed={unit === "ml"} onClick={() => setUnit("ml")} className={segBtnCls(unit === "ml")}>
            ml
          </button>
        </div>
      </div>

      {state.error && (
        <p role="alert" className={errorCls}>
          {state.error}
        </p>
      )}
      {state.ok && (
        <p role="status" className={successCls}>
          Meta salva. O aluno já vê a barra de progresso.
        </p>
      )}
      {removeError && (
        <p role="alert" className={errorCls}>
          {removeError}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={pending} className={`${btnPrimaryCls} !h-11 !w-auto px-5 text-sm`}>
          {pending ? "Salvando..." : goalMl === null ? "Definir meta" : "Salvar meta"}
        </button>
        {goalMl !== null && (
          <button
            type="button"
            disabled={removing}
            onClick={() => {
              if (!confirm("Remover a meta de água deste aluno? O histórico de registros continua guardado.")) return;
              setRemoveError(null);
              startRemove(async () => {
                const res = await removeHydrationGoal({ student_id: studentId });
                if (res.error) setRemoveError(res.error);
              });
            }}
            className={`${btnGhostCls} text-red-600 dark:text-red-400`}
          >
            {removing ? "Removendo..." : "Remover meta"}
          </button>
        )}
      </div>
    </form>
  );
}
