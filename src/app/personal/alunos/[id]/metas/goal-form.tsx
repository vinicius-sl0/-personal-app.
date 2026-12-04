"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { GOAL_KINDS, type GoalKind } from "@/lib/goals";
import { btnPrimaryCls, errorCls, inputCls, labelCls, segBtnCls, segGroupCls, successCls } from "@/lib/ui";
import { createGoal, type GoalFormState } from "./actions";

type Option = { id: string; name: string };

// Sugestão de nome conforme o tipo (o Personal pode trocar).
const TITLE_HINT: Record<GoalKind, string> = {
  frequencia: "Ex.: Treinar 4× por semana",
  carga: "Ex.: Supino com 60 kg",
  medida: "Ex.: Chegar a 68 kg",
  manual: "Ex.: Correr 5 km",
};

export default function GoalForm({ studentId, exercises, metrics }: { studentId: string; exercises: Option[]; metrics: (Option & { unit: string | null })[] }) {
  const [state, action, pending] = useActionState<GoalFormState, FormData>(createGoal, {});
  const [kind, setKind] = useState<GoalKind>("frequencia");
  const [metricId, setMetricId] = useState("");
  const form = useRef<HTMLFormElement>(null);

  // Meta criada: limpa o formulário para a próxima.
  useEffect(() => {
    if (state.ok) form.current?.reset();
  }, [state]);

  const unit = kind === "frequencia" ? "treinos/semana" : kind === "carga" ? "kg" : kind === "medida" ? (metrics.find((m) => m.id === metricId)?.unit ?? "") : "";

  return (
    <form ref={form} action={action} className="space-y-4" noValidate>
      <input type="hidden" name="student_id" value={studentId} />
      <input type="hidden" name="kind" value={kind} />

      <div className="space-y-1.5">
        <span className={labelCls}>Tipo de meta</span>
        <div role="group" aria-label="Tipo de meta" className={`${segGroupCls} flex-wrap`}>
          {GOAL_KINDS.map((k) => (
            <button key={k.value} type="button" aria-pressed={kind === k.value} onClick={() => setKind(k.value)} className={segBtnCls(kind === k.value)}>
              {k.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted">{GOAL_KINDS.find((k) => k.value === kind)?.help}</p>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="goal-title" className={labelCls}>
          Nome da meta
        </label>
        <input id="goal-title" name="title" required maxLength={120} placeholder={TITLE_HINT[kind]} className={inputCls} autoComplete="off" />
      </div>

      {kind === "carga" && (
        <div className="space-y-1.5">
          <label htmlFor="goal-exercise" className={labelCls}>
            Exercício
          </label>
          <select id="goal-exercise" name="exercise_id" defaultValue="" className={inputCls}>
            <option value="">Selecione...</option>
            {exercises.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {kind === "medida" && (
        <div className="space-y-1.5">
          <label htmlFor="goal-metric" className={labelCls}>
            Medida
          </label>
          <select id="goal-metric" name="metric_id" value={metricId} onChange={(e) => setMetricId(e.target.value)} className={inputCls}>
            <option value="">Selecione...</option>
            {metrics.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
                {m.unit ? ` (${m.unit})` : ""}
              </option>
            ))}
          </select>
          <p className="text-xs text-muted">O ponto de partida é o último valor medido. Serve para subir ou para baixar (ex.: peso de 80 para 75 kg).</p>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="goal-target" className={labelCls}>
            Alvo{unit && <span className="font-normal text-muted"> ({unit})</span>}
          </label>
          <input id="goal-target" name="target_value" inputMode="decimal" required placeholder={kind === "frequencia" ? "4" : "Ex.: 60"} className={inputCls} />
        </div>
        {kind === "manual" && (
          <div className="space-y-1.5">
            <label htmlFor="goal-unit" className={labelCls}>
              Unidade
            </label>
            <input id="goal-unit" name="unit" maxLength={20} placeholder="km, min, kg..." className={inputCls} />
          </div>
        )}
        {kind === "manual" && (
          <div className="space-y-1.5">
            <label htmlFor="goal-start" className={labelCls}>
              Valor inicial <span className="font-normal text-muted">(opcional)</span>
            </label>
            <input id="goal-start" name="start_value" inputMode="decimal" placeholder="Ex.: 2" className={inputCls} />
          </div>
        )}
        {kind === "manual" && (
          <div className="space-y-1.5">
            <label htmlFor="goal-current" className={labelCls}>
              Valor atual <span className="font-normal text-muted">(opcional)</span>
            </label>
            <input id="goal-current" name="current_value" inputMode="decimal" placeholder="Ex.: 3" className={inputCls} />
          </div>
        )}
        <div className="space-y-1.5">
          <label htmlFor="goal-due" className={labelCls}>
            Prazo <span className="font-normal text-muted">(opcional)</span>
          </label>
          <input id="goal-due" name="due_date" type="date" className={inputCls} />
        </div>
      </div>

      {state.error && (
        <p role="alert" className={errorCls}>
          {state.error}
        </p>
      )}
      {state.ok && (
        <p role="status" className={successCls}>
          Meta criada. O aluno já vê no Início dele.
        </p>
      )}

      <button type="submit" disabled={pending} className={`${btnPrimaryCls} sm:!w-auto sm:px-6`}>
        {pending ? "Salvando..." : "Criar meta"}
      </button>
    </form>
  );
}
