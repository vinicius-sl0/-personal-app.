"use client";

import { useState } from "react";
import { Clock, Info, StickyNote } from "lucide-react";
import { WEEKDAYS } from "@/lib/attendance";
import { DISCLAIMER, fmtG, fmtKcal, fmtTime, itemAmount, mealTypeLabel, sortMeals, sumMacros, weekSummary, type Meal } from "@/lib/nutrition";
import { cardCls, displayNumberCls, segBtnCls, segGroupCls } from "@/lib/ui";
import { Scoreboard } from "@/components/ui/scoreboard";

// Planejamento semanal só para leitura (aluno; prévia do Personal): escolhe o dia e vê as refeições
// em cartões, com os alimentos, quantidades e calorias aproximadas.
export default function MealPlanView({ meals, notes, today }: { meals: Meal[]; notes: string | null; today: number }) {
  const daysWithMeals = new Set(meals.map((m) => m.weekday));
  const [day, setDay] = useState(daysWithMeals.has(today) || daysWithMeals.size === 0 ? today : Math.min(...daysWithMeals));
  const dayMeals = sortMeals(meals.filter((m) => m.weekday === day));
  const dayTotal = sumMacros(dayMeals.flatMap((m) => m.items));
  const week = weekSummary(meals);

  return (
    <div className="space-y-4">
      <p className="flex items-start gap-2 rounded-xl border border-brand/30 bg-brand-soft/60 px-3 py-2.5 text-sm text-soft">
        <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-brand-ink" />
        {DISCLAIMER}
      </p>

      {notes && <p className="whitespace-pre-line rounded-xl border border-line bg-subtle/50 px-4 py-3 text-sm text-soft">{notes}</p>}

      <Scoreboard
        label="Resumo da semana"
        items={[
          { label: "Média por dia", value: week.avgPerDay ? fmtKcal(week.avgPerDay) : "—", sub: `${week.daysWithMeals} dia(s) com refeições` },
          { label: "Média por refeição", value: week.avgPerMeal ? fmtKcal(week.avgPerMeal) : "—", sub: `${week.meals} refeição(ões) na semana` },
          { label: "Neste dia", value: dayTotal.kcal ? fmtKcal(dayTotal.kcal) : "—", sub: dayMeals.length ? `P ${fmtG(dayTotal.protein_g)} · C ${fmtG(dayTotal.carb_g)} · G ${fmtG(dayTotal.fat_g)}` : "sem refeições" },
        ]}
      />

      <div role="group" aria-label="Dia da semana" className={`${segGroupCls} !grid grid-cols-7`}>
        {WEEKDAYS.map((w) => (
          <button key={w.value} type="button" aria-pressed={day === w.value} onClick={() => setDay(w.value)} className={`${segBtnCls(day === w.value)} !px-0`}>
            <span className="block">{w.short}</span>
            <span aria-hidden className={`mx-auto mt-0.5 block size-1 rounded-full ${w.value === today ? "bg-current" : daysWithMeals.has(w.value) ? "bg-current opacity-30" : "opacity-0"}`} />
            {w.value === today && <span className="sr-only"> (hoje)</span>}
          </button>
        ))}
      </div>

      {dayMeals.length === 0 ? (
        <p className={`${cardCls} p-5 text-sm text-muted`}>Nenhuma refeição orientada para {WEEKDAYS.find((w) => w.value === day)?.long.toLowerCase()}.</p>
      ) : (
        <ol className="grid gap-4 lg:grid-cols-2">
          {dayMeals.map((m) => (
            <li key={m.id}>
              <MealCard meal={m} />
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

export function MealCard({ meal, children }: { meal: Meal; children?: React.ReactNode }) {
  const total = sumMacros(meal.items);
  return (
    <article className={`${cardCls} flex h-full flex-col overflow-hidden`}>
      {meal.image_url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={meal.image_url} alt={`Imagem da refeição: ${meal.name ?? mealTypeLabel(meal.meal_type)}`} className="aspect-[16/9] w-full object-cover" loading="lazy" />
      )}
      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-xs font-medium text-muted">
              <Clock aria-hidden className="size-3.5" />
              {fmtTime(meal.time_of_day) ?? "Sem horário"} · {mealTypeLabel(meal.meal_type)}
            </p>
            <h3 className="mt-0.5 text-lg font-semibold leading-tight">{meal.name || mealTypeLabel(meal.meal_type)}</h3>
          </div>
          {total.kcal > 0 && (
            <p className="shrink-0 text-right">
              <span className={`text-xl text-brand-ink ${displayNumberCls}`}>{Math.round(total.kcal)}</span>
              <span className="block text-[11px] text-muted">kcal ≈</span>
            </p>
          )}
        </header>

        {meal.items.length > 0 ? (
          <table className="mt-3 w-full text-sm">
            <thead className="sr-only">
              <tr>
                <th>Alimento</th>
                <th>Quantidade</th>
                <th>Calorias</th>
              </tr>
            </thead>
            <tbody>
              {meal.items.map((i) => (
                <tr key={i.id} className="border-t border-line">
                  <td className="py-2 pr-2 font-medium">{i.name}</td>
                  <td className="py-2 pr-2 text-soft">{itemAmount(i)}</td>
                  <td className="whitespace-nowrap py-2 text-right tabular-nums text-muted">{i.kcal !== null ? `${Math.round(i.kcal)} kcal` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="mt-3 text-sm text-muted">Nenhum alimento nesta refeição.</p>
        )}

        {total.kcal > 0 && (
          <p className="mt-2 text-xs text-muted">
            Proteína {fmtG(total.protein_g)} · Carboidrato {fmtG(total.carb_g)} · Gordura {fmtG(total.fat_g)}
            {total.missing > 0 && ` · ${total.missing} item(ns) sem valor`}
          </p>
        )}

        {meal.notes && (
          <p className="mt-3 flex items-start gap-2 rounded-lg bg-subtle/60 px-3 py-2 text-sm text-soft">
            <StickyNote aria-hidden className="mt-0.5 size-3.5 shrink-0" />
            <span className="whitespace-pre-line">{meal.notes}</span>
          </p>
        )}
        {children}
      </div>
    </article>
  );
}
