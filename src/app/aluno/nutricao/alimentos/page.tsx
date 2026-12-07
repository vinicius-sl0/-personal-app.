import { Apple } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { FoodRow } from "@/lib/nutrition";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardHeader } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/states";
import FoodTable from "@/components/nutrition/food-table";

export const metadata = { title: "Guia de substituições" };

// Tabela de alimentos do Personal, só para consulta: ajuda a trocar um alimento por outro do mesmo grupo.
export default async function AlunoAlimentosPage() {
  await requireRole("aluno");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("foods")
    .select("id, name, category, kcal, protein_g, carb_g, fat_g, household, is_archived")
    .eq("is_archived", false)
    .order("name");

  return (
    <>
      <PageHeader
        back={{ href: "/aluno/nutricao", label: "Nutrição" }}
        title="Guia de substituições"
        description="Compare alimentos do mesmo grupo para trocar um pelo outro. Ajuste a porção para ver os valores."
      />
      {error ? (
        <ErrorState message={`Não foi possível carregar os alimentos: ${error.message}`} />
      ) : (
        <Card>
          <CardHeader icon={<Apple className="size-4" />} title="Tabela de alimentos" description="Valores aproximados. Consulte um nutricionista para ajustes individuais." />
          <FoodTable foods={(data ?? []) as FoodRow[]} emptyText="Seu Personal ainda não cadastrou alimentos." />
        </Card>
      )}
    </>
  );
}
