"use client";

import { useState, useTransition } from "react";
import { Spinner } from "@/components/ui/field";
import { btnPrimaryCls, errorCls, inputCls } from "@/lib/ui";
import { WEEKDAYS } from "@/lib/attendance";
import { isMinor } from "@/lib/utils";
import { createStudent } from "../actions";

export type CreatedStudent = { id: string; name: string; inviteUrl: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^[0-9+() .-]{8,20}$/;
const FIELDS = ["full_name", "email", "phone", "birth_date", "guardian_name", "guardian_email", "guardian_phone"] as const;
type FieldName = (typeof FIELDS)[number];

// Mesmas regras do servidor (actions.ts), só para avisar antes de enviar. Quem decide é o servidor.
function problem(name: FieldName, fd: FormData): string | null {
  const v = String(fd.get(name) ?? "").trim();
  switch (name) {
    case "full_name":
      return v.length < 2 ? "Informe o nome completo." : null;
    case "email":
      return EMAIL.test(v) ? null : "Informe um e-mail válido.";
    case "phone":
    case "guardian_phone":
      return !v || PHONE.test(v) ? null : "Telefone incompleto. Ex.: (85) 99999-9999";
    case "birth_date": {
      const d = new Date(`${v}T00:00:00`);
      return !v || Number.isNaN(d.getTime()) || d > new Date() || d < new Date("1900-01-01T00:00:00")
        ? "Informe uma data de nascimento entre 1900 e hoje."
        : null;
    }
    case "guardian_name":
      return !v && isMinor(String(fd.get("birth_date") ?? "")) ? "Aluno menor de 18 anos: informe o nome do responsável legal." : null;
    case "guardian_email":
      return !v || EMAIL.test(v) ? null : "E-mail do responsável inválido.";
  }
}

// (85) 99999-9999 enquanto digita. Começou com "+"? É número de outro país: não mexe.
function maskPhone(v: string) {
  if (v.trimStart().startsWith("+")) return v;
  const d = v.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 2) return d;
  const cut = d.length === 11 ? 7 : 6;
  return `(${d.slice(0, 2)}) ${d.slice(2, cut)}${d.length > cut ? `-${d.slice(cut)}` : ""}`;
}

function Field({ label, name, hint, error, children }: { label: string; name: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={`aluno-${name}`} className="text-sm font-medium">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`aluno-${name}-info`} className="animate-slide-up text-xs font-medium text-red-600 dark:text-red-400">
          {error}
        </p>
      ) : (
        hint && (
          <p id={`aluno-${name}-info`} className="text-xs text-muted">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

export default function StudentForm({ onCreated }: { onCreated: (student: CreatedStudent) => void }) {
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [minor, setMinor] = useState(false);
  const [pending, startTransition] = useTransition();

  function check(name: FieldName, form: HTMLFormElement | null) {
    if (!form) return;
    const message = problem(name, new FormData(form)) ?? undefined;
    setErrors((e) => ({ ...e, [name]: message }));
  }

  const field = (name: FieldName) => ({
    id: `aluno-${name}`,
    name,
    className: inputCls,
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": `aluno-${name}-info`,
    onBlur: (e: React.FocusEvent<HTMLInputElement>) => {
      if (name === "birth_date") setMinor(isMinor(e.target.value));
      // Campo vazio só vira erro ao enviar (ou se já estava marcado): não brigar com quem só passou por ele.
      if (e.target.value || errors[name]) check(name, e.target.form);
    },
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      if (errors[name]) check(name, e.target.form);
    },
  });
  const phoneField = (name: "phone" | "guardian_phone") => {
    const props = field(name);
    return {
      ...props,
      type: "tel",
      inputMode: "tel" as const,
      autoComplete: "off",
      placeholder: "(85) 99999-9999",
      onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
        // Só formata digitando no fim: apagar ou corrigir no meio não faz o cursor pular.
        const deleting = (e.nativeEvent as InputEvent).inputType?.startsWith("delete");
        if (!deleting && e.target.selectionStart === e.target.value.length) e.target.value = maskPhone(e.target.value);
        props.onChange(e);
      },
    };
  };

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const el = e.currentTarget;
    const fd = new FormData(el);
    const found: Partial<Record<FieldName, string>> = {};
    for (const name of FIELDS) found[name] = problem(name, fd) ?? undefined;
    setErrors(found);
    setServerError(null);

    const first = FIELDS.find((n) => found[n]);
    if (first) {
      const input = el.elements.namedItem(first) as HTMLInputElement;
      const details = input.closest("details");
      if (details) details.open = true;
      input.focus({ preventScroll: true });
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      input.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "center" });
      if (!calm) input.animate({ transform: [0, -6, 6, -4, 4, 0].map((x) => `translateX(${x}px)`) }, { duration: 300 });
      return;
    }

    startTransition(async () => {
      try {
        const res = await createStudent({}, fd);
        if (res.studentId && res.inviteUrl && res.studentName) {
          onCreated({ id: res.studentId, name: res.studentName, inviteUrl: res.inviteUrl });
        } else setServerError(res.error ?? "Não foi possível cadastrar o aluno. Tente novamente.");
      } catch {
        setServerError("Sem resposta do servidor. Confira a internet e veja na lista se o aluno já foi criado antes de tentar de novo.");
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <Field label="Nome completo" name="full_name" error={errors.full_name}>
        <input {...field("full_name")} required autoComplete="off" data-autofocus />
      </Field>

      <Field label="E-mail" name="email" error={errors.email} hint="O aluno usará este e-mail para entrar. Ele não poderá ser trocado depois.">
        <input {...field("email")} type="email" inputMode="email" required autoComplete="off" />
      </Field>

      <Field label="Telefone / WhatsApp (opcional)" name="phone" error={errors.phone} hint="Número de outro país? Comece com + e o código.">
        <input {...phoneField("phone")} />
      </Field>

      <Field label="Data de nascimento" name="birth_date" error={errors.birth_date} hint="Necessária para aplicar as regras de menores de idade.">
        <input {...field("birth_date")} type="date" required />
      </Field>

      <Field label="Sexo" name="sex">
        <select id="aluno-sex" name="sex" defaultValue="nao_informado" className={inputCls}>
          <option value="nao_informado">Não informar</option>
          <option value="feminino">Feminino</option>
          <option value="masculino">Masculino</option>
          <option value="outro">Outro</option>
        </select>
      </Field>

      <Field label="Objetivo (opcional)" name="goal">
        <textarea
          id="aluno-goal"
          name="goal"
          rows={3}
          maxLength={500}
          className={`${inputCls} h-auto py-2`}
          placeholder="Ex.: emagrecimento, ganho de massa, condicionamento"
        />
      </Field>

      <fieldset className="space-y-1.5">
        <legend className="text-sm font-medium">Dias de treino (opcional)</legend>
        <div className="grid grid-cols-7 gap-1">
          {WEEKDAYS.map((w) => (
            <label key={w.value} className="relative cursor-pointer">
              <input type="checkbox" name="training_days" value={w.value} aria-label={w.long} className="peer sr-only" />
              <span className="flex h-11 items-center justify-center rounded-lg border border-line-strong text-xs font-semibold transition peer-checked:border-brand peer-checked:bg-brand peer-checked:text-brand-contrast peer-focus-visible:ring-2 peer-focus-visible:ring-focus">
                {w.short}
              </span>
            </label>
          ))}
        </div>
        <p className="text-xs text-muted">
          Usados na Frequência para marcar faltas. Pode deixar em branco e definir depois.
        </p>
      </fieldset>

      <details open={minor} className="rounded-lg border border-line p-3">
        <summary className="cursor-pointer text-sm font-medium">
          Responsável legal (obrigatório para menores de 18 anos)
        </summary>
        <div className="mt-3 space-y-4">
          <Field label="Nome do responsável" name="guardian_name" error={errors.guardian_name}>
            <input {...field("guardian_name")} autoComplete="off" />
          </Field>
          <Field label="E-mail do responsável" name="guardian_email" error={errors.guardian_email}>
            <input {...field("guardian_email")} type="email" autoComplete="off" />
          </Field>
          <Field label="Telefone do responsável" name="guardian_phone" error={errors.guardian_phone}>
            <input {...phoneField("guardian_phone")} />
          </Field>
        </div>
      </details>

      {serverError && <p role="alert" className={errorCls}>{serverError}</p>}

      <button type="submit" disabled={pending} aria-label="Cadastrar e gerar convite" className={btnPrimaryCls}>
        {pending ? <Spinner className="size-5" /> : "Cadastrar e gerar convite"}
      </button>
    </form>
  );
}
