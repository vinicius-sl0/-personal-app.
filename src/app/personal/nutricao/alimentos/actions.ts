"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { FOOD_CATEGORIES, type FoodCategory } from "@/lib/nutrition";

export type FoodFormState = { ok?: boolean; error?: string };

const num = (max: number) =>
  z.preprocess((v) => (typeof v === "string" ? (v.trim() === "" ? 0 : Number(v.replace(",", "."))) : v), z.number().min(0).max(max));

const schema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2, "O nome precisa ter pelo menos 2 letras.").max(80),
  category: z.enum(FOOD_CATEGORIES.map((c) => c.value) as [FoodCategory, ...FoodCategory[]]),
  kcal: num(900),
  protein_g: num(100),
  carb_g: num(100),
  fat_g: num(100),
  household: z.string().trim().max(60).optional(),
});

function revalidate() {
  revalidatePath("/personal/nutricao/alimentos");
  revalidatePath("/aluno/nutricao/alimentos");
}

// Cadastrar ou editar alimento (valores por 100 g).
export async function saveFood(_prev: FoodFormState, fd: FormData): Promise<FoodFormState> {
  const profile = await requireRole("personal");
  const parsed = schema.safeParse({
    id: fd.get("id") || undefined,
    name: fd.get("name"),
    category: fd.get("category"),
    kcal: fd.get("kcal"),
    protein_g: fd.get("protein_g"),
    carb_g: fd.get("carb_g"),
    fat_g: fd.get("fat_g"),
    household: fd.get("household") ?? undefined,
  });
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return { error: first?.path[0] === "name" ? first.message : "Confira os valores: calorias até 900 e nutrientes até 100 g (por 100 g do alimento)." };
  }
  const { id, household, ...rest } = parsed.data;
  if (rest.protein_g + rest.carb_g + rest.fat_g > 100) return { error: "Proteína + carboidrato + gordura não passam de 100 g em 100 g de alimento." };
  const values = { ...rest, household: household || null };

  const supabase = await createClient();
  if (id) {
    const { data, error } = await supabase.from("foods").update(values).eq("id", id).select("id");
    if (error) return { error: error.code === "23505" ? "Já existe um alimento com esse nome." : "Não foi possível salvar: " + error.message };
    if (!data?.length) return { error: "Alimento não encontrado." };
  } else {
    const { error } = await supabase.from("foods").insert({ ...values, owner_id: profile.id });
    if (error) return { error: error.code === "23505" ? "Já existe um alimento com esse nome." : "Não foi possível cadastrar: " + error.message };
  }
  revalidate();
  return { ok: true };
}

export async function setFoodArchived(input: unknown): Promise<FoodFormState> {
  await requireRole("personal");
  const parsed = z.object({ id: z.string().uuid(), archived: z.boolean() }).safeParse(input);
  if (!parsed.success) return { error: "Alimento inválido." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("foods").update({ is_archived: parsed.data.archived }).eq("id", parsed.data.id).select("id");
  if (error) return { error: "Não foi possível alterar: " + error.message };
  if (!data?.length) return { error: "Alimento não encontrado." };
  revalidate();
  return { ok: true };
}

// Excluir: as refeições que já usam o alimento continuam com o nome e os valores copiados.
export async function deleteFood(input: unknown): Promise<FoodFormState> {
  await requireRole("personal");
  const parsed = z.object({ id: z.string().uuid() }).safeParse(input);
  if (!parsed.success) return { error: "Alimento inválido." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("foods").delete().eq("id", parsed.data.id).select("id");
  if (error) return { error: "Não foi possível excluir: " + error.message };
  if (!data?.length) return { error: "Alimento não encontrado." };
  revalidate();
  return { ok: true };
}
