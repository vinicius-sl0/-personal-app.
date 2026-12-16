import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { loadNutritionOverview } from "@/lib/nutrition-overview";
import NutritionOverviewView from "@/components/nutrition/nutrition-overview-view";

export const metadata = { title: "Nutrição" };

export default async function NutricaoVisaoGeralPage() {
  await requireRole("personal");
  const supabase = await createClient();
  const { rows, weeks, error } = await loadNutritionOverview(supabase);
  return <NutritionOverviewView rows={rows} weeks={weeks} error={error} />;
}
