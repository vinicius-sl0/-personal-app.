"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { GOAL_MAX_ML, GOAL_MIN_ML } from "@/lib/hydration";

export type HydrationGoalState = { ok?: boolean; error?: string };

const schema = z.object({
  student_id: z.string().uuid(),
  goal: z.coerce.number().refine((v) => Number.isFinite(v), "inválido"),
  unit: z.enum(["ml", "l"]),
});

// Meta diária de água (só o Personal do aluno). Sem upsert de propósito: a permissão de UPDATE
// cobre só goal_ml, então primeiro tenta atualizar e, se não existir, cria.
export async function setHydrationGoal(_prev: HydrationGoalState, fd: FormData): Promise<HydrationGoalState> {
  const profile = await requireRole("personal");
  const parsed = schema.safeParse({
    student_id: fd.get("student_id"),
    goal: String(fd.get("goal") ?? "").replace(",", "."),
    unit: fd.get("unit"),
  });
  if (!parsed.success) return { error: "Informe a meta em números (ex.: 2,5 L ou 2500 ml)." };
  const ml = Math.round(parsed.data.unit === "l" ? parsed.data.goal * 1000 : parsed.data.goal);
  if (ml < GOAL_MIN_ML || ml > GOAL_MAX_ML) return { error: `A meta precisa ficar entre ${GOAL_MIN_ML / 1000} L e ${GOAL_MAX_ML / 1000} L por dia.` };

  const supabase = await createClient();
  const sid = parsed.data.student_id;
  const { data: updated, error: upErr } = await supabase.from("hydration_goals").update({ goal_ml: ml }).eq("student_id", sid).select("student_id");
  if (upErr) return { error: "Não foi possível salvar: " + upErr.message };
  if (!updated?.length) {
    const { error } = await supabase.from("hydration_goals").insert({ student_id: sid, personal_id: profile.id, goal_ml: ml });
    if (error) return { error: "Não foi possível salvar: " + error.message };
  }

  revalidatePath(`/personal/alunos/${sid}/nutricao`);
  revalidatePath(`/personal/alunos/${sid}`);
  return { ok: true };
}

export async function removeHydrationGoal(input: unknown): Promise<HydrationGoalState> {
  await requireRole("personal");
  const parsed = z.object({ student_id: z.string().uuid() }).safeParse(input);
  if (!parsed.success) return { error: "Aluno inválido." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("hydration_goals").delete().eq("student_id", parsed.data.student_id).select("student_id");
  if (error) return { error: "Não foi possível remover: " + error.message };
  if (!data?.length) return { error: "Este aluno não tem meta para remover." };
  revalidatePath(`/personal/alunos/${parsed.data.student_id}/nutricao`);
  return { ok: true };
}
