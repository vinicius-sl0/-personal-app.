import { BRAND } from "@/lib/brand";

// Frases da foto do botão central das abas. A primeira é a que abre; "Trocar frase" passa para a próxima.
// Para mudar, é só editar esta lista. Frases curtas: cabem até 3 linhas.
export const PHOTO_PHRASES: string[] = [
  ...(BRAND.motto ? [BRAND.motto] : []),
  "Um dia de cada vez, mais forte a cada dia.",
  "Disciplina hoje, resultado amanhã.",
  "Feito é melhor que perfeito.",
  "Constância vence a pressa.",
  "Mais um treino para a conta.",
  "O difícil de hoje é o leve de amanhã.",
  "Comece. Continue. Repita.",
];
