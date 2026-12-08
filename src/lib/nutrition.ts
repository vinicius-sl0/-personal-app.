// Orientações de alimentação (Nutrição, etapa 2). Rótulos e cálculos puros (servidor e navegador).
// DECISÃO: no app é sempre "orientação/sugestão de alimentação", nunca "dieta" (prescrever dieta é
// exclusivo de nutricionista — Lei 8.234/1991). Toda tela do planejamento mostra DISCLAIMER.

import type { Database } from "@/types/database.types";

export type FoodCategory = Database["public"]["Enums"]["food_category"];
export type MealType = Database["public"]["Enums"]["meal_type"];
export type MealPlanStatus = Database["public"]["Enums"]["meal_plan_status"];

export const DISCLAIMER =
  "Orientações gerais de alimentação, com valores aproximados. Não substituem o acompanhamento de um nutricionista.";

export const FOOD_CATEGORIES: { value: FoodCategory; label: string }[] = [
  { value: "proteinas", label: "Proteínas" },
  { value: "carboidratos", label: "Carboidratos" },
  { value: "gorduras", label: "Gorduras" },
  { value: "frutas", label: "Frutas" },
  { value: "vegetais", label: "Vegetais" },
  { value: "laticinios", label: "Laticínios" },
  { value: "bebidas", label: "Bebidas" },
  { value: "outros", label: "Outros" },
];
export const categoryLabel = (c: FoodCategory) => FOOD_CATEGORIES.find((x) => x.value === c)?.label ?? c;

// Na ordem do dia (também a ordem usada quando a refeição não tem horário).
export const MEAL_TYPES: { value: MealType; label: string; time: string }[] = [
  { value: "cafe_manha", label: "Café da manhã", time: "07:00" },
  { value: "lanche_manha", label: "Lanche da manhã", time: "10:00" },
  { value: "almoco", label: "Almoço", time: "12:30" },
  { value: "lanche_tarde", label: "Lanche da tarde", time: "16:00" },
  { value: "jantar", label: "Jantar", time: "19:30" },
  { value: "ceia", label: "Ceia", time: "22:00" },
];
export const mealTypeLabel = (t: MealType) => MEAL_TYPES.find((x) => x.value === t)?.label ?? t;
const mealTypeOrder = (t: MealType) => MEAL_TYPES.findIndex((x) => x.value === t);

export const PLAN_STATUS: Record<MealPlanStatus, { label: string; tone: "success" | "warning" | "neutral" }> = {
  ativo: { label: "Publicado", tone: "success" },
  rascunho: { label: "Rascunho", tone: "warning" },
  encerrado: { label: "Encerrado", tone: "neutral" },
};

export type Macros = { kcal: number; protein_g: number; carb_g: number; fat_g: number };
export type FoodRow = Macros & {
  id: string;
  name: string;
  category: FoodCategory;
  household: string | null;
  is_archived: boolean;
};

export type MealItem = {
  id: string;
  food_id: string | null;
  name: string;
  quantity_g: number | null;
  portion: string | null;
  kcal: number | null;
  protein_g: number | null;
  carb_g: number | null;
  fat_g: number | null;
  position: number;
};
export type Meal = {
  id: string;
  weekday: number;
  meal_type: MealType;
  time_of_day: string | null; // "12:30:00"
  name: string | null;
  notes: string | null;
  image_path: string | null;
  image_url?: string | null; // link temporário (1 h)
  position: number;
  items: MealItem[];
};

const round1 = (n: number) => Math.round(n * 10) / 10;

// Valores para uma quantidade em gramas, a partir dos valores por 100 g.
export function macrosFor(food: Macros, grams: number): Macros {
  const f = grams / 100;
  return { kcal: round1(food.kcal * f), protein_g: round1(food.protein_g * f), carb_g: round1(food.carb_g * f), fat_g: round1(food.fat_g * f) };
}

export function sumMacros(items: Pick<MealItem, "kcal" | "protein_g" | "carb_g" | "fat_g">[]): Macros & { missing: number } {
  let missing = 0;
  const t = items.reduce<Macros>(
    (a, i) => {
      if (i.kcal === null) missing++;
      return { kcal: a.kcal + (i.kcal ?? 0), protein_g: a.protein_g + (i.protein_g ?? 0), carb_g: a.carb_g + (i.carb_g ?? 0), fat_g: a.fat_g + (i.fat_g ?? 0) };
    },
    { kcal: 0, protein_g: 0, carb_g: 0, fat_g: 0 },
  );
  return { kcal: round1(t.kcal), protein_g: round1(t.protein_g), carb_g: round1(t.carb_g), fat_g: round1(t.fat_g), missing };
}

export function sortMeals<T extends Pick<Meal, "time_of_day" | "meal_type" | "position">>(meals: T[]) {
  return [...meals].sort(
    (a, b) =>
      (a.time_of_day ?? MEAL_TYPES[mealTypeOrder(a.meal_type)]?.time ?? "").localeCompare(b.time_of_day ?? MEAL_TYPES[mealTypeOrder(b.meal_type)]?.time ?? "") ||
      mealTypeOrder(a.meal_type) - mealTypeOrder(b.meal_type) ||
      a.position - b.position,
  );
}

// Resumo da semana: média de kcal por dia (só dias com refeição) e por refeição.
export function weekSummary(meals: Pick<Meal, "weekday" | "items">[]) {
  const days = new Map<number, number>();
  let mealsWithKcal = 0;
  let total = 0;
  for (const m of meals) {
    const k = sumMacros(m.items).kcal;
    days.set(m.weekday, (days.get(m.weekday) ?? 0) + k);
    if (m.items.some((i) => i.kcal !== null)) {
      mealsWithKcal++;
      total += k;
    }
  }
  const dayValues = [...days.values()];
  return {
    daysWithMeals: days.size,
    avgPerDay: dayValues.length ? Math.round(dayValues.reduce((a, b) => a + b, 0) / dayValues.length) : 0,
    avgPerMeal: mealsWithKcal ? Math.round(total / mealsWithKcal) : 0,
    meals: meals.length,
  };
}

// Busca sem diferenciar acento nem maiúscula ("acai" acha "Açaí").
export const normText = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export const fmtKcal = (n: number) => `${Math.round(n).toLocaleString("pt-BR")} kcal`;
export const fmtG = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} g`;
export const fmtTime = (t: string | null) => (t ? t.slice(0, 5) : null);

// "200 g" / "2 colheres de sopa (30 g)"
export function itemAmount(i: Pick<MealItem, "quantity_g" | "portion">) {
  if (i.portion && i.quantity_g) return `${i.portion} (${fmtG(i.quantity_g)})`;
  if (i.portion) return i.portion;
  if (i.quantity_g) return fmtG(i.quantity_g);
  return "—";
}

export const MEAL_IMAGES_BUCKET = "meal-images";
export function mealImagePrefix(studentId: string, planId: string, mealId: string) {
  return `${studentId}/${planId}/${mealId}/`;
}

// Dia da semana ISO (1 = segunda ... 7 = domingo) de uma data AAAA-MM-DD.
export function isoWeekdayOf(date: string) {
  const d = new Date(`${date}T12:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}
