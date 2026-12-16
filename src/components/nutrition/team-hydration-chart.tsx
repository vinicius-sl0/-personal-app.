"use client";

import ColumnChart from "@/components/charts/column-chart";
import type { WeekPoint } from "@/lib/nutrition-overview";

// Gráfico da visão geral: % dos dias em que os alunos (com meta) bateram a meta de água, por semana.
// Componente de navegador porque passa função de formatação ao gráfico.
export default function TeamHydrationChart({ weeks }: { weeks: WeekPoint[] }) {
  const fmt = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("pt-BR", { timeZone: "UTC", day: "2-digit", month: "2-digit" });
  const data = weeks.map((w) => ({
    label: fmt(w.start),
    title: `Semana de ${fmt(w.start)}${w.studentDays ? ` · média ${(w.avgMl / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} L por dia` : " · sem dados"}`,
    value: w.rate ?? 0,
  }));
  return (
    <ColumnChart
      data={data}
      ariaLabel="Porcentagem dos dias com a meta de água batida, por semana, nas últimas 8 semanas"
      unit="Dias com a meta batida (%)"
      xLabel="Semana"
      format={(v) => `${v}%`}
    />
  );
}
