"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function dismissOnboarding(): Promise<{ error?: string }> {
  const profile = await requireRole("personal");
  const supabase = await createClient();
  const { error } = await supabase
    .from("personal_profiles")
    .update({ onboarding_dismissed_at: new Date().toISOString() })
    .eq("profile_id", profile.id);
  if (error) return { error: `Não foi possível pular o guia: ${error.message}` };
  revalidatePath("/personal", "layout");
  return {};
}

// Último passo do guia. Devolve `finished: true` só na primeira vez.
export async function markStudentViewOpened(): Promise<{ finished: boolean }> {
  const profile = await requireRole("personal");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("personal_profiles")
    .update({ onboarding_student_view_at: new Date().toISOString() })
    .eq("profile_id", profile.id)
    .is("onboarding_student_view_at", null)
    .is("onboarding_dismissed_at", null)
    .select("profile_id");
  if (error || !data?.length) return { finished: false };
  revalidatePath("/personal", "layout");
  return { finished: true };
}
