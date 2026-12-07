import { Apple } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { FoodRow } from "@/lib/nutrition";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardHeader } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/states";
import FoodManager from "./food-manager";

export const metadata = { title: "Tabela de alimentos" };

export default async function AlimentosPage() {
  const profile = await requireRole("personal");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("foods")
    .select("id, name, category, kcal, protein_g, carb_g, fat_g, household, is_archived")
    .eq("owner_id", profile.id)
    .order("name");

  return (
    <>
      <PageHeader
        title="Tabela de alimentos"
        description="Os alimentos que você usa nas orientações de alimentação. As calorias das refeições são calculadas a partir daqui. Os alunos veem esta tabela como guia de substituições."
      />
      {error ? (
        <ErrorState message={`Não foi possível carregar os alimentos: ${error.message}`} />
      ) : (
        <Card>
          <CardHeader icon={<Apple className="size-4" />} title="Alimentos" description={`${(data ?? []).filter((f) => !f.is_archived).length} cadastrado(s) · valores por 100 g`} />
          <FoodManager foods={(data ?? []) as FoodRow[]} />
        </Card>
      )}
    </>
  );
}
