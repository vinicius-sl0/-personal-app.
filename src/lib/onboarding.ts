import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export type OnboardingStep = {
  key: "aluno" | "ficha" | "publicar" | "visao";
  label: string;
  description: string;
  doneText: string;
  done: boolean;
  href: string; // tela onde o passo acontece
  target: string; // elemento destacado: [data-tour="..."]
  hint: string;
};

// Passos do guia. Os três primeiros vêm dos próprios dados; só "ver como aluno" e "pular" são
// gravados (migração 20261219000001). null = não mostrar: pulou, terminou ou a migração não rodou.
// Aluno e ficha são contados pela RLS: só os deste Personal.
export const loadOnboarding = cache(async (profileId: string): Promise<OnboardingStep[] | null> => {
  const supabase = await createClient();
  const { data: state, error } = await supabase
    .from("personal_profiles")
    .select("onboarding_student_view_at, onboarding_dismissed_at")
    .eq("profile_id", profileId)
    .maybeSingle();
  if (error || !state || state.onboarding_dismissed_at || state.onboarding_student_view_at) return null;

  const [students, plans] = await Promise.all([
    supabase.from("students").select("id").neq("status", "arquivado").order("created_at", { ascending: false }).limit(1),
    supabase.from("workout_plans").select("id, student_id, status").eq("is_template", false).order("created_at", { ascending: false }).limit(200),
  ]);
  if (students.error || plans.error) return null;

  const student = students.data[0];
  const latest = plans.data[0];
  const published = plans.data.find((p) => p.status === "ativo" || p.status === "encerrado");
  const viewId = published?.student_id ?? student?.id;

  return [
    {
      key: "aluno",
      label: "Cadastre seu primeiro aluno",
      description: "Com nome, e-mail e data de nascimento o convite já fica pronto.",
      doneText: "Aluno criado!",
      done: !!student || !!latest,
      href: "/personal/alunos",
      target: "novo-aluno",
      hint: "Abra o cadastro e preencha os dados do aluno.",
    },
    {
      key: "ficha",
      label: "Monte uma ficha de treino",
      description: "Escolha o aluno, adicione os exercícios e salve.",
      doneText: "Ficha criada!",
      done: !!latest,
      href: "/personal/treinos/novo",
      target: "escolher-aluno",
      hint: "Escolha para quem é a ficha. O editor abre em seguida.",
    },
    {
      key: "publicar",
      label: "Publique a ficha",
      description: "O aluno só vê a ficha depois de publicada.",
      doneText: "Ficha publicada!",
      done: !!published,
      href: latest ? `/personal/alunos/${latest.student_id}/treinos/${latest.id}` : "/personal/treinos/novo",
      target: "publicar-ficha",
      hint: "O rascunho vira a ficha ativa e o aluno recebe um aviso.",
    },
    {
      key: "visao",
      label: "Veja como o aluno vê",
      description: "Confira a ficha do jeito que ela aparece para ele.",
      doneText: "Tudo pronto!",
      done: false,
      href: viewId ? `/personal/alunos/${viewId}` : "/personal/alunos",
      target: "ver-como-aluno",
      hint: "Abre a ficha publicada como o aluno a vê.",
    },
  ];
});
