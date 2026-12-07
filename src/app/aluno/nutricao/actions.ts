"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { MAX_ML, MIN_ML } from "@/lib/hydration";

type Result = { ok?: boolean; error?: string };

async function myStudentId(supabase: Awaited<ReturnType<typeof createClient>>, userId: string) {
  const { data } = await supabase.from("students").select("id, status").eq("user_id", userId).maybeSingle();
  return data;
}

// Registrar água. O id vem do navegador: se a internet falhar e a pessoa tocar "Tentar de novo",
// o mesmo registro não é gravado duas vezes (23505 = já estava gravado).
const addSchema = z.object({
  id: z.string().uuid(),
  amount: z.number().int().min(MIN_ML).max(MAX_ML),
});

export async function addWater(input: unknown): Promise<Result> {
  const profile = await requireRole("aluno");
  const parsed = addSchema.safeParse(input);
  if (!parsed.success) return { error: `Informe uma quantidade entre ${MIN_ML} e ${MAX_ML} ml.` };

  const supabase = await createClient();
  const student = await myStudentId(supabase, profile.id);
  if (!student) return { error: "Seu cadastro de aluno não foi encontrado." };
  if (student.status !== "ativo" && student.status !== "pausado") return { error: "Sua conta ainda não está ativa." };

  const { error } = await supabase.from("water_logs").insert({ id: parsed.data.id, student_id: student.id, amount_ml: parsed.data.amount });
  if (error && error.code !== "23505") return { error: "Não foi possível registrar: " + error.message };

  revalidatePath("/aluno/nutricao");
  return { ok: true };
}

// Desfazer um registro (o banco só deixa apagar os das últimas 48 h).
export async function undoWater(input: unknown): Promise<Result> {
  await requireRole("aluno");
  const parsed = z.object({ id: z.string().uuid() }).safeParse(input);
  if (!parsed.success) return { error: "Registro inválido." };

  const supabase = await createClient();
  const { data, error } = await supabase.from("water_logs").delete().eq("id", parsed.data.id).select("id");
  if (error) return { error: "Não foi possível desfazer: " + error.message };
  if (!data?.length) return { error: "Esse registro não pode mais ser desfeito." };

  revalidatePath("/aluno/nutricao");
  return { ok: true };
}

// Lembretes de água: cada aluno escolhe os próprios horários, o descanso e a frase.
const reminderSchema = z.object({
  enabled: z.boolean(),
  hours: z.array(z.number().int().min(0).max(23)).max(24),
  quietStart: z.number().int().min(0).max(23),
  quietEnd: z.number().int().min(0).max(23),
  message: z.string().trim().max(120),
});

export async function setWaterReminders(input: unknown): Promise<Result> {
  const profile = await requireRole("aluno");
  const parsed = reminderSchema.safeParse(input);
  if (!parsed.success) return { error: "Confira os horários e a frase (até 120 caracteres)." };
  const { enabled, hours, quietStart, quietEnd, message } = parsed.data;
  if (message && message.length < 3) return { error: "A frase precisa ter pelo menos 3 caracteres (ou deixe em branco)." };
  if (enabled && hours.length === 0) return { error: "Escolha pelo menos um horário ou desligue os lembretes." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .update({
      water_reminder_enabled: enabled,
      water_reminder_hours: [...new Set(hours)].sort((a, b) => a - b),
      water_quiet_start: quietStart,
      water_quiet_end: quietEnd,
      water_reminder_message: message || null,
    })
    .eq("id", profile.id)
    .select("id");
  if (error) return { error: "Não foi possível salvar: " + error.message };
  if (!data?.length) return { error: "Perfil não encontrado." };

  revalidatePath("/aluno/nutricao");
  return { ok: true };
}
