"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type GoalFormState = { error?: string; ok?: boolean };

// Número com vírgula ou ponto ("72,5"). Vazio = null.
const decimal = (label: string) =>
  z
    .string()
    .trim()
    .transform((v) => v.replace(",", "."))
    .refine((v) => v === "" || (/^\d{1,7}(\.\d{1,2})?$/.test(v)), `${label}: informe um número (ex.: 72,5).`)
    .transform((v) => (v === "" ? null : Number(v)));

const createSchema = z
  .object({
    student_id: z.uuid(),
    kind: z.enum(["frequencia", "carga", "medida", "manual"], "Escolha o tipo da meta."),
    title: z.string().trim().min(2, "Dê um nome para a meta.").max(120, "Nome muito longo."),
    exercise_id: z.string(),
    metric_id: z.string(),
    target_value: decimal("Alvo"),
    current_value: decimal("Valor atual"),
    start_value: decimal("Valor inicial"),
    unit: z.string().trim().max(20, "Unidade muito longa."),
    due_date: z.string().refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v), "Data inválida."),
  })
  .superRefine((d, ctx) => {
    if (d.target_value === null) ctx.addIssue({ code: "custom", message: "Informe o alvo da meta." });
    if (d.kind === "frequencia" && d.target_value !== null && (d.target_value < 1 || d.target_value > 7 || !Number.isInteger(d.target_value)))
      ctx.addIssue({ code: "custom", message: "Frequência: informe de 1 a 7 treinos por semana." });
    if (d.kind === "carga" && !z.uuid().safeParse(d.exercise_id).success) ctx.addIssue({ code: "custom", message: "Escolha o exercício." });
    if (d.kind === "medida" && !z.uuid().safeParse(d.metric_id).success) ctx.addIssue({ code: "custom", message: "Escolha a medida." });
    if (d.kind === "manual" && !d.unit) ctx.addIssue({ code: "custom", message: "Informe a unidade (ex.: km, min, kg)." });
  });

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");

export async function createGoal(_prev: GoalFormState, formData: FormData): Promise<GoalFormState> {
  const profile = await requireRole("personal");
  const parsed = createSchema.safeParse({
    student_id: str(formData, "student_id"),
    kind: str(formData, "kind"),
    title: str(formData, "title"),
    exercise_id: str(formData, "exercise_id"),
    metric_id: str(formData, "metric_id"),
    target_value: str(formData, "target_value"),
    current_value: str(formData, "current_value"),
    start_value: str(formData, "start_value"),
    unit: str(formData, "unit"),
    due_date: str(formData, "due_date"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const d = parsed.data;
  const supabase = await createClient();

  // Medida: o ponto de partida é o último valor medido agora (para medir o caminho até o alvo).
  let start = d.kind === "manual" ? d.start_value : null;
  if (d.kind === "medida") {
    const { data: last } = await supabase
      .from("v_student_metric_series")
      .select("value_numeric")
      .eq("student_id", d.student_id)
      .eq("metric_id", d.metric_id)
      .order("assessed_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    start = last?.value_numeric != null ? Number(last.value_numeric) : null;
  }

  // Sem ".select()" no INSERT: a RLS decide (só o Personal do aluno grava).
  const { error } = await supabase.from("student_goals").insert({
    student_id: d.student_id,
    personal_id: profile.id,
    kind: d.kind,
    title: d.title,
    exercise_id: d.kind === "carga" ? d.exercise_id : null,
    metric_id: d.kind === "medida" ? d.metric_id : null,
    start_value: start,
    target_value: d.target_value!,
    current_value: d.kind === "manual" ? d.current_value : null,
    unit: d.kind === "manual" ? d.unit : null,
    due_date: d.due_date || null,
  });
  if (error) {
    console.error("createGoal:", error.message);
    return { error: `Não foi possível criar a meta: ${error.message}` };
  }
  revalidatePath(`/personal/alunos/${d.student_id}`, "layout");
  return { ok: true };
}

const updateSchema = z.object({
  id: z.uuid(),
  student_id: z.uuid(),
  title: z.string().trim().min(2, "Dê um nome para a meta.").max(120, "Nome muito longo."),
  target_value: decimal("Alvo"),
  current_value: decimal("Valor atual"),
  due_date: z.string().refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v), "Data inválida."),
});

export async function updateGoal(_prev: GoalFormState, formData: FormData): Promise<GoalFormState> {
  await requireRole("personal");
  const parsed = updateSchema.safeParse({
    id: str(formData, "id"),
    student_id: str(formData, "student_id"),
    title: str(formData, "title"),
    target_value: str(formData, "target_value"),
    current_value: str(formData, "current_value"),
    due_date: str(formData, "due_date"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const d = parsed.data;
  if (d.target_value === null) return { error: "Informe o alvo da meta." };

  const supabase = await createClient();
  const patch: { title: string; target_value: number; due_date: string | null; current_value?: number | null } = {
    title: d.title,
    target_value: d.target_value,
    due_date: d.due_date || null,
  };
  if (formData.has("current_value")) patch.current_value = d.current_value; // só metas "manual" mostram esse campo
  const { error } = await supabase.from("student_goals").update(patch).eq("id", d.id);
  if (error) {
    console.error("updateGoal:", error.message);
    return { error: `Não foi possível salvar: ${error.message}` };
  }
  revalidatePath(`/personal/alunos/${d.student_id}`, "layout");
  return { ok: true };
}

const idSchema = z.object({ id: z.uuid(), student_id: z.uuid() });

export async function setGoalActive(formData: FormData): Promise<GoalFormState> {
  await requireRole("personal");
  const parsed = idSchema.safeParse({ id: str(formData, "id"), student_id: str(formData, "student_id") });
  if (!parsed.success) return { error: "Meta inválida." };
  const supabase = await createClient();
  const { error } = await supabase.from("student_goals").update({ active: str(formData, "active") === "true" }).eq("id", parsed.data.id);
  if (error) return { error: `Não foi possível alterar: ${error.message}` };
  revalidatePath(`/personal/alunos/${parsed.data.student_id}`, "layout");
  return { ok: true };
}

export async function deleteGoal(formData: FormData): Promise<GoalFormState> {
  await requireRole("personal");
  const parsed = idSchema.safeParse({ id: str(formData, "id"), student_id: str(formData, "student_id") });
  if (!parsed.success) return { error: "Meta inválida." };
  const supabase = await createClient();
  const { error } = await supabase.from("student_goals").delete().eq("id", parsed.data.id);
  if (error) return { error: `Não foi possível excluir: ${error.message}` };
  revalidatePath(`/personal/alunos/${parsed.data.student_id}`, "layout");
  return { ok: true };
}
