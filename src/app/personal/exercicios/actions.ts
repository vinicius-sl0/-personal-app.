"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { EXERCISE_IMAGE_POSITION, EXERCISE_MEDIA_BUCKET, exerciseImagePrefix } from "@/lib/exercise-media";

export type ExerciseFormState = { error?: string };

const difficultyEnum = z.enum(["iniciante", "intermediario", "avancado"]);
const urlOrEmpty = z
  .string()
  .trim()
  .max(500)
  .refine((v) => v === "" || /^https?:\/\//i.test(v), "O link do vídeo precisa começar com http:// ou https://.");

const schema = z.object({
  name: z.string().trim().min(2, "Informe o nome do exercício.").max(150, "Nome muito longo."),
  primary_muscle_group_id: z.uuid("Escolha o grupo muscular principal."),
  secondary_muscle_group_ids: z.array(z.uuid()).max(10),
  equipment_id: z.uuid("Escolha o equipamento.").or(z.literal("")),
  difficulty: difficultyEnum,
  instructions: z.string().trim().max(2000, "Descrição muito longa."),
  video_url: urlOrEmpty,
  // Gasto calórico médio ESTIMADO por minuto (opcional). Aceita vírgula: "7,5".
  kcal_per_min: z
    .string()
    .trim()
    .transform((v) => v.replace(",", "."))
    .refine((v) => v === "" || (/^\d+(\.\d{1,2})?$/.test(v) && Number(v) > 0 && Number(v) <= 30), {
      message: "Calorias por minuto: informe um número entre 0,1 e 30 (ex.: 7,5) ou deixe em branco.",
    })
    .transform((v) => (v === "" ? null : Number(v))),
});

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");

function parseForm(formData: FormData) {
  return schema.safeParse({
    name: str(formData, "name"),
    primary_muscle_group_id: str(formData, "primary_muscle_group_id"),
    secondary_muscle_group_ids: formData.getAll("secondary_muscle_group_ids").map(String),
    equipment_id: str(formData, "equipment_id"),
    difficulty: str(formData, "difficulty") || "iniciante",
    instructions: str(formData, "instructions"),
    video_url: str(formData, "video_url").trim(),
    kcal_per_min: str(formData, "kcal_per_min"),
  });
}

// Grava o link de vídeo em exercise_media (source "youtube" para links do YouTube, "externo" para os demais).
async function saveVideo(
  supabase: Awaited<ReturnType<typeof createClient>>,
  exerciseId: string,
  url: string,
) {
  if (!url) return;
  const source = /youtube\.com|youtu\.be/i.test(url) ? "youtube" : "externo";
  await supabase.from("exercise_media").insert({
    exercise_id: exerciseId,
    kind: "video",
    source,
    url,
    position: 0,
  });
}

export async function createExercise(
  _prev: ExerciseFormState,
  formData: FormData,
): Promise<ExerciseFormState> {
  const profile = await requireRole("personal");
  const parsed = parseForm(formData);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const d = parsed.data;

  const supabase = await createClient();
  // O id é gerado aqui e o INSERT vai SEM ".select()": a regra de leitura de exercises
  // (can_view_exercise) busca o exercício pelo id e ainda não enxerga a linha recém-criada,
  // então pedir a linha de volta fazia o banco recusar com "violates row-level security policy".
  const exercise = { id: randomUUID() };
  const { error } = await supabase
    .from("exercises")
    .insert({
      id: exercise.id,
      owner_id: profile.id,
      name: d.name,
      instructions: d.instructions || null,
      primary_muscle_group_id: d.primary_muscle_group_id,
      equipment_id: d.equipment_id || null,
      difficulty: d.difficulty,
      kcal_per_min: d.kcal_per_min,
    });

  if (error) {
    if (error.code === "23505") return { error: "Já existe um exercício com este nome." };
    console.error("createExercise:", error.message);
    return { error: "Não foi possível cadastrar o exercício. Tente novamente." };
  }

  if (d.secondary_muscle_group_ids.length > 0) {
    await supabase.from("exercise_muscle_groups").insert(
      d.secondary_muscle_group_ids
        .filter((id) => id !== d.primary_muscle_group_id)
        .map((muscle_group_id) => ({ exercise_id: exercise.id, muscle_group_id })),
    );
  }

  await saveVideo(supabase, exercise.id, d.video_url);

  revalidatePath("/personal/exercicios");
  redirect("/personal/exercicios");
}

export async function updateExercise(
  _prev: ExerciseFormState,
  formData: FormData,
): Promise<ExerciseFormState> {
  await requireRole("personal");
  const id = str(formData, "id");
  if (!z.uuid().safeParse(id).success) return { error: "Exercício inválido." };

  const parsed = parseForm(formData);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const d = parsed.data;

  const supabase = await createClient();

  // A RLS só permite atualizar exercícios do próprio Personal.
  const { error } = await supabase
    .from("exercises")
    .update({
      name: d.name,
      instructions: d.instructions || null,
      primary_muscle_group_id: d.primary_muscle_group_id,
      equipment_id: d.equipment_id || null,
      difficulty: d.difficulty,
      kcal_per_min: d.kcal_per_min,
    })
    .eq("id", id);

  if (error) {
    if (error.code === "23505") return { error: "Já existe um exercício com este nome." };
    console.error("updateExercise:", error.message);
    return { error: "Não foi possível salvar as alterações." };
  }

  await supabase.from("exercise_muscle_groups").delete().eq("exercise_id", id);
  if (d.secondary_muscle_group_ids.length > 0) {
    await supabase.from("exercise_muscle_groups").insert(
      d.secondary_muscle_group_ids
        .filter((mid) => mid !== d.primary_muscle_group_id)
        .map((muscle_group_id) => ({ exercise_id: id, muscle_group_id })),
    );
  }

  // Substitui o vídeo principal (mantém no máximo 1 nesta versão simples).
  await supabase.from("exercise_media").delete().eq("exercise_id", id).eq("position", 0);
  await saveVideo(supabase, id, d.video_url);

  revalidatePath("/personal/exercicios");
  revalidatePath(`/personal/exercicios/${id}`);
  redirect("/personal/exercicios");
}

export async function archiveExercise(formData: FormData) {
  await requireRole("personal");
  const id = str(formData, "id");
  if (!z.uuid().safeParse(id).success) return;

  const supabase = await createClient();
  const { error } = await supabase.from("exercises").update({ is_archived: true }).eq("id", id);
  if (error) console.error("archiveExercise:", error.message);
  revalidatePath("/personal/exercicios");
}

export async function unarchiveExercise(formData: FormData) {
  await requireRole("personal");
  const id = str(formData, "id");
  if (!z.uuid().safeParse(id).success) return;

  const supabase = await createClient();
  const { error } = await supabase.from("exercises").update({ is_archived: false }).eq("id", id);
  if (error) console.error("unarchiveExercise:", error.message);
  revalidatePath("/personal/exercicios");
}

// "Duplicar e personalizar": usado para copiar um exercício e ajustar sem afetar o original
// (hoje todo exercício já é do próprio Personal, mas a ação continua útil para variações,
// ex.: "Agachamento livre" -> "Agachamento livre (minha variação)").
export async function duplicateExercise(formData: FormData) {
  const profile = await requireRole("personal");
  const id = str(formData, "id");
  if (!z.uuid().safeParse(id).success) return;

  const supabase = await createClient();
  const { data: original } = await supabase
    .from("exercises")
    .select("name, instructions, primary_muscle_group_id, equipment_id, difficulty, kcal_per_min")
    .eq("id", id)
    .maybeSingle();
  if (!original) return;

  // Mesmo cuidado do createExercise: id gerado aqui, INSERT sem ".select()".
  const newId = randomUUID();
  const { error: dupError } = await supabase
    .from("exercises")
    .insert({ ...original, id: newId, owner_id: profile.id, name: `${original.name} (cópia)` });
  if (dupError) console.error("duplicateExercise:", dupError.message);
  const created = dupError ? null : { id: newId };

  const { data: secondary } = await supabase
    .from("exercise_muscle_groups")
    .select("muscle_group_id")
    .eq("exercise_id", id);

  if (created && secondary && secondary.length > 0) {
    await supabase.from("exercise_muscle_groups").insert(
      secondary.map((s) => ({ exercise_id: created.id, muscle_group_id: s.muscle_group_id })),
    );
  }

  revalidatePath("/personal/exercicios");
  if (created) redirect(`/personal/exercicios/${created.id}`);
}

// ---------------------------------------------------------------------
// Imagem do exercício (o navegador já enviou o arquivo ao Storage; aqui só registramos).
// ---------------------------------------------------------------------
const imageSchema = z.object({ exerciseId: z.uuid(), storagePath: z.string().min(1).max(300) });

async function removeImageRows(supabase: Awaited<ReturnType<typeof createClient>>, exerciseId: string) {
  const { data: old } = await supabase
    .from("exercise_media")
    .select("id, storage_path")
    .eq("exercise_id", exerciseId)
    .eq("kind", "imagem")
    .eq("position", EXERCISE_IMAGE_POSITION);
  const paths = (old ?? []).map((o) => o.storage_path).filter((p): p is string => !!p);
  if (paths.length) {
    const { error } = await supabase.storage.from(EXERCISE_MEDIA_BUCKET).remove(paths);
    if (error) return { error: "Não foi possível apagar a imagem antiga: " + error.message };
  }
  if (old?.length) {
    const { error } = await supabase.from("exercise_media").delete().in("id", old.map((o) => o.id));
    if (error) return { error: "Não foi possível apagar a imagem antiga: " + error.message };
  }
  return {};
}

export async function saveExerciseImage(input: unknown): Promise<{ error?: string; ok?: boolean }> {
  const profile = await requireRole("personal");
  const parsed = imageSchema.safeParse(input);
  if (!parsed.success) return { error: "Dados da imagem inválidos." };
  const { exerciseId, storagePath } = parsed.data;
  if (!storagePath.startsWith(exerciseImagePrefix(profile.id, exerciseId))) return { error: "Caminho de arquivo inválido." };

  const supabase = await createClient();
  const removed = await removeImageRows(supabase, exerciseId);
  if (removed.error) return removed;

  const { error } = await supabase.from("exercise_media").insert({
    exercise_id: exerciseId,
    kind: "imagem",
    source: "upload",
    storage_path: storagePath,
    position: EXERCISE_IMAGE_POSITION,
  });
  if (error) return { error: "Não foi possível salvar a imagem: " + error.message };

  revalidatePath(`/personal/exercicios/${exerciseId}`);
  revalidatePath("/personal/exercicios");
  return { ok: true };
}

export async function removeExerciseImage(exerciseId: string): Promise<{ error?: string; ok?: boolean }> {
  await requireRole("personal");
  if (!z.uuid().safeParse(exerciseId).success) return { error: "Exercício inválido." };
  const supabase = await createClient();
  const removed = await removeImageRows(supabase, exerciseId);
  if (removed.error) return removed;
  revalidatePath(`/personal/exercicios/${exerciseId}`);
  revalidatePath("/personal/exercicios");
  return { ok: true };
}
