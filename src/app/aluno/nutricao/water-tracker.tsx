"use client";

import { useState } from "react";
import { GlassWater, Plus, Undo2 } from "lucide-react";
import { formatClock } from "@/lib/attendance";
import { formatLiters, formatMl, MAX_ML, MIN_ML, percentOf, QUICK_AMOUNTS, type WaterLog } from "@/lib/hydration";
import { btnGhostCls, btnSecondaryCls, displayNumberCls, errorCls, inputCls } from "@/lib/ui";
import { useToast } from "@/components/ui/toast";
import { addWater, undoWater } from "./actions";

// Registro rápido de água do dia. Só mostra como registrado DEPOIS que o banco confirma
// (a página é atualizada pela própria ação); em caso de falha, a mensagem aparece e dá para tentar de novo
// sem duplicar (o id do registro é o mesmo).
export default function WaterTracker({ total, goal, logs }: { total: number; goal: number | null; logs: WaterLog[] }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null); // qual botão está gravando
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ id: string; amount: number } | null>(null);
  const [custom, setCustom] = useState("");

  const pct = percentOf(total, goal);
  const done = goal !== null && total >= goal;

  async function add(amount: number, key: string, id: string = crypto.randomUUID()) {
    setBusy(key);
    setError(null);
    try {
      const res = await addWater({ id, amount });
      if (res.error) {
        setError(res.error);
        setFailed({ id, amount });
        return;
      }
      setFailed(null);
      if (key === "custom") setCustom("");
      toast.success(`+${formatMl(amount)} registrado`);
    } catch (err) {
      console.error("addWater:", err);
      setError("Falha de conexão. Confira a internet e tente de novo.");
      setFailed({ id, amount });
    } finally {
      setBusy(null);
    }
  }

  async function undo(id: string) {
    setBusy(`undo-${id}`);
    setError(null);
    try {
      const res = await undoWater({ id });
      if (res.error) setError(res.error);
      else toast.success("Registro desfeito");
    } catch (err) {
      console.error("undoWater:", err);
      setError("Falha de conexão ao desfazer. Tente de novo.");
    } finally {
      setBusy(null);
    }
  }

  const customMl = Number(custom.replace(",", "."));
  const customOk = Number.isInteger(customMl) && customMl >= MIN_ML && customMl <= MAX_ML;

  return (
    <div className="space-y-5">
      <div>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <p>
            <span className={`text-4xl leading-none sm:text-5xl ${displayNumberCls}`}>{formatLiters(total)}</span>
            {goal && <span className="ml-2 text-soft">de {formatLiters(goal)}</span>}
          </p>
          {pct !== null && <span className={`text-2xl ${displayNumberCls} ${done ? "text-brand-ink" : "text-soft"}`}>{pct}%</span>}
        </div>
        {goal ? (
          <div
            role="progressbar"
            aria-label="Meta de água de hoje"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.min(100, pct ?? 0)}
            className="mt-3 h-3 overflow-hidden rounded-full bg-subtle-strong"
          >
            <div className="h-full rounded-full bg-brand transition-[width] duration-500 ease-out" style={{ width: `${Math.min(100, pct ?? 0)}%` }} />
          </div>
        ) : (
          <p className="mt-2 text-sm text-muted">Seu Personal ainda não definiu sua meta diária. Você já pode registrar a água normalmente.</p>
        )}
        {done && <p className="mt-2 text-sm font-medium text-brand-ink">Meta de hoje batida! Os lembretes param até amanhã.</p>}
        {goal && !done && <p className="mt-2 text-sm text-soft">Faltam {formatMl(goal - total)} para a meta de hoje.</p>}
      </div>

      <div>
        <p className="mb-2 text-sm font-medium text-strong">Registrar água</p>
        <div className="grid grid-cols-3 gap-2">
          {QUICK_AMOUNTS.map((ml) => (
            <button
              key={ml}
              type="button"
              disabled={busy !== null}
              onClick={() => add(ml, String(ml))}
              className={`${btnSecondaryCls} !h-14 flex-col !gap-0.5 !px-2`}
            >
              <span className="inline-flex items-center gap-1 font-display text-base font-semibold">
                <Plus aria-hidden className="size-3.5" />
                {busy === String(ml) ? "..." : `${ml} ml`}
              </span>
              <span className="text-[11px] text-muted">{ml === 200 ? "copo" : ml === 300 ? "copo grande" : "garrafinha"}</span>
            </button>
          ))}
        </div>
        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (customOk) add(customMl, "custom");
            else setError(`Digite uma quantidade inteira entre ${MIN_ML} e ${MAX_ML} ml.`);
          }}
        >
          <label className="sr-only" htmlFor="water-custom">
            Outra quantidade em ml
          </label>
          <div className="relative flex-1">
            <input
              id="water-custom"
              inputMode="numeric"
              value={custom}
              onChange={(e) => setCustom(e.target.value.replace(/[^\d]/g, "").slice(0, 4))}
              placeholder="Outra quantidade"
              className={`${inputCls} !h-11 pr-10`}
            />
            <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted">ml</span>
          </div>
          <button type="submit" disabled={busy !== null || !custom} className={`${btnSecondaryCls} !h-11`}>
            {busy === "custom" ? "Salvando..." : "Adicionar"}
          </button>
        </form>
      </div>

      {error && (
        <div role="alert" className={`${errorCls} flex flex-wrap items-center justify-between gap-2`}>
          <span>{error}</span>
          {failed && (
            <button type="button" disabled={busy !== null} onClick={() => add(failed.amount, "retry", failed.id)} className="font-semibold underline">
              Tentar de novo
            </button>
          )}
        </div>
      )}

      <div>
        <p className="mb-1 text-sm font-medium text-strong">Registros de hoje</p>
        {logs.length === 0 ? (
          <p className="text-sm text-muted">Nenhum registro hoje ainda.</p>
        ) : (
          <ul className="divide-y divide-line">
            {logs.map((l) => (
              <li key={l.id} className="flex items-center gap-3 py-2">
                <GlassWater aria-hidden className="size-4 shrink-0 text-brand-ink" />
                <span className="w-12 text-sm tabular-nums text-muted">{formatClock(l.logged_at)}</span>
                <span className="flex-1 text-sm font-medium tabular-nums">{formatMl(l.amount_ml)}</span>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => undo(l.id)}
                  aria-label={`Desfazer ${formatMl(l.amount_ml)} das ${formatClock(l.logged_at)}`}
                  className={`${btnGhostCls} !h-8 text-xs`}
                >
                  <Undo2 aria-hidden className="size-3.5" /> {busy === `undo-${l.id}` ? "..." : "Desfazer"}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
