"use client";

import { useState } from "react";
import Link from "next/link";
import { DEFAULT_REMINDER_MESSAGE } from "@/lib/hydration";
import { btnPrimaryCls, errorCls, inputCls, labelCls } from "@/lib/ui";
import { useToast } from "@/components/ui/toast";
import { setWaterReminders } from "./actions";

export type WaterReminderSettings = { enabled: boolean; hours: number[]; quietStart: number; quietEnd: number; message: string };

const ALL_HOURS = Array.from({ length: 24 }, (_, h) => h);
const hh = (h: number) => `${String(h).padStart(2, "0")}h`;

// Mesma regra do banco (private.in_quiet_hours): descanso pode atravessar a meia-noite (22h → 7h).
function inQuiet(h: number, s: number, e: number) {
  if (s === e) return false;
  return s < e ? h >= s && h < e : h >= s || h < e;
}

// Lembretes de água: o aluno escolhe os horários, o período de descanso e a frase. O envio é feito pelo banco.
export default function WaterReminderForm({ initial }: { initial: WaterReminderSettings }) {
  const toast = useToast();
  const [value, setValue] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changed = JSON.stringify(value) !== JSON.stringify(saved);
  const active = value.hours.filter((h) => !inQuiet(h, value.quietStart, value.quietEnd));

  const toggle = (h: number) =>
    setValue((v) => ({ ...v, hours: v.hours.includes(h) ? v.hours.filter((x) => x !== h) : [...v.hours, h].sort((a, b) => a - b) }));

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const res = await setWaterReminders(value);
      if (res.error) {
        setError(res.error);
        return;
      }
      setSaved(value);
      toast.success("Lembretes salvos");
    } catch (err) {
      console.error("setWaterReminders:", err);
      setError("Falha de conexão ao salvar. Tente novamente.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          checked={value.enabled}
          onChange={(e) => setValue((v) => ({ ...v, enabled: e.target.checked }))}
          className="mt-0.5 size-5 shrink-0 accent-[var(--brand)]"
        />
        <span className="text-sm">
          <span className="font-medium">Me lembrar de beber água</span>
          <span className="block text-muted">Param sozinhos no dia em que você bater a meta.</span>
        </span>
      </label>

      <fieldset disabled={!value.enabled} className={`space-y-5 ${value.enabled ? "" : "opacity-50"}`}>
        <div className="space-y-2">
          <p id="water-hours-label" className={labelCls}>
            Horários
          </p>
          <div role="group" aria-labelledby="water-hours-label" className="grid grid-cols-6 gap-1.5 sm:grid-cols-8">
            {ALL_HOURS.map((h) => {
              const on = value.hours.includes(h);
              const quiet = inQuiet(h, value.quietStart, value.quietEnd);
              return (
                <button
                  key={h}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(h)}
                  title={quiet ? "No seu período de descanso" : undefined}
                  className={`h-9 rounded-[10px] border text-xs font-semibold tabular-nums transition-colors ${
                    on
                      ? quiet
                        ? "border-brand/40 bg-brand/15 text-soft line-through"
                        : "border-brand bg-brand text-brand-contrast"
                      : quiet
                        ? "border-line bg-subtle/40 text-muted/60"
                        : "border-line bg-card text-soft hover:border-line-strong"
                  }`}
                >
                  {hh(h)}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid max-w-sm grid-cols-2 gap-3">
          <label className="space-y-1.5">
            <span className={labelCls}>Descanso: das</span>
            <select value={value.quietStart} onChange={(e) => setValue((v) => ({ ...v, quietStart: Number(e.target.value) }))} className={`${inputCls} !h-11`}>
              {ALL_HOURS.map((h) => (
                <option key={h} value={h}>
                  {hh(h)}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1.5">
            <span className={labelCls}>até as</span>
            <select value={value.quietEnd} onChange={(e) => setValue((v) => ({ ...v, quietEnd: Number(e.target.value) }))} className={`${inputCls} !h-11`}>
              {ALL_HOURS.map((h) => (
                <option key={h} value={h}>
                  {hh(h)}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="block space-y-1.5">
          <span className={labelCls}>
            Frase do lembrete <span className="font-normal text-muted">(opcional)</span>
          </span>
          <input
            value={value.message}
            maxLength={120}
            onChange={(e) => setValue((v) => ({ ...v, message: e.target.value }))}
            placeholder={DEFAULT_REMINDER_MESSAGE}
            className={inputCls}
          />
        </label>
      </fieldset>

      <p className="text-sm text-soft">
        {!value.enabled
          ? "Lembretes desligados."
          : active.length === 0
            ? "Nenhum horário fora do descanso: você não vai receber lembretes."
            : `Você recebe o aviso às ${active.map(hh).join(", ")}${value.quietStart !== value.quietEnd ? `, nunca entre ${hh(value.quietStart)} e ${hh(value.quietEnd)}` : ""}.`}{" "}
        Para receber com o app fechado, ative os{" "}
        <Link href="/aluno/notificacoes" className="font-medium text-brand-ink underline-offset-2 hover:underline">
          avisos no celular
        </Link>
        .
      </p>

      {error && (
        <p role="alert" className={errorCls}>
          {error}
        </p>
      )}

      {changed && (
        <button type="button" onClick={save} disabled={saving} className={`${btnPrimaryCls} !h-11 !w-auto px-5 text-sm`}>
          {saving ? "Salvando..." : "Salvar lembretes"}
        </button>
      )}
    </div>
  );
}
