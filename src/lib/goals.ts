// METAS DO ALUNO — tipos, rótulos e cálculo do progresso (servidor e navegador).

export type GoalKind = "frequencia" | "carga" | "medida" | "manual";

export const GOAL_KINDS: { value: GoalKind; label: string; help: string }[] = [
  { value: "frequencia", label: "Frequência", help: "Treinos concluídos por semana (conta sozinho pelo check-out)." },
  { value: "carga", label: "Carga em um exercício", help: "Maior carga registrada no exercício (conta sozinho pelas séries)." },
  { value: "medida", label: "Medida da avaliação", help: "Peso, % de gordura, cintura... (conta sozinho pelas avaliações)." },
  { value: "manual", label: "Outra (eu atualizo)", help: "Qualquer outro objetivo; o progresso é atualizado por você." },
];

export type GoalRow = {
  id: string;
  kind: GoalKind;
  title: string;
  exercise_id: string | null;
  metric_id: string | null;
  start_value: number | null;
  target_value: number;
  current_value: number | null;
  unit: string | null;
  due_date: string | null;
  active: boolean;
  created_at: string;
};

export type GoalProgress = GoalRow & {
  current: number | null; // null = ainda sem dado (nenhuma série/avaliação)
  start: number | null;
  pct: number; // 0..100
  done: boolean;
  unitLabel: string;
  decimals: number;
  sourceLabel: string; // de onde vem o número ("esta semana", "maior carga", "última avaliação"...)
  missing?: string; // exercício/medida excluído
};

// Progresso: para cima (carga, frequência) = atual ÷ alvo; para medidas com início, a distância
// percorrida do início até o alvo (serve para perder ou ganhar: 80 → 75 kg ou 15 → 18 kg).
export function progressOf(current: number | null, target: number, start: number | null) {
  if (current === null) return 0;
  if (start !== null && start !== target) {
    const p = (current - start) / (target - start);
    return Math.max(0, Math.min(100, Math.round(p * 100)));
  }
  if (target <= 0) return current <= target ? 100 : 0;
  return Math.max(0, Math.min(100, Math.round((current / target) * 100)));
}

export function formatGoalValue(v: number, decimals = 1) {
  return v.toLocaleString("pt-BR", { maximumFractionDigits: decimals });
}
