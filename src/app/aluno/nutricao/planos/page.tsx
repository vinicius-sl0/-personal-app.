import { History } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/assessment";
import { listMealPlans } from "@/lib/meal-plan-data";
import { PLAN_STATUS } from "@/lib/nutrition";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/badge";
import { ListLink } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/states";

export const metadata = { title: "Orientações anteriores" };

export default async function AlunoPlanosPage() {
  const profile = await requireRole("aluno");
  const supabase = await createClient();
  const { data: student } = await supabase.from("students").select("id").eq("user_id", profile.id).maybeSingle();
  const { plans, error } = student ? await listMealPlans(supabase, student.id) : { plans: [], error: "Cadastro de aluno não encontrado." };
  const day = (iso: string | null) => (iso ? formatDate(iso.slice(0, 10)) : "");

  return (
    <>
      <PageHeader back={{ href: "/aluno/nutricao", label: "Nutrição" }} title="Orientações de alimentação" description="O planejamento atual e os anteriores." />
      {error && <ErrorState message={`Não foi possível carregar: ${error}`} />}
      {!error && plans.length === 0 && <EmptyState icon={<History className="size-5" />} title="Nada por aqui ainda" description="Quando seu Personal publicar orientações, elas aparecem aqui." />}
      <ul className="space-y-2">
        {plans.map((p) => (
          <li key={p.id}>
            <ListLink href={`/aluno/nutricao/planos/${p.id}`} aside={<Badge tone={p.status === "ativo" ? "success" : "neutral"} dot>{p.status === "ativo" ? "Atual" : PLAN_STATUS[p.status].label}</Badge>}>
              <span className="font-medium">{p.title}</span>
              <span className="block text-xs text-muted">
                {p.status === "ativo" ? `Desde ${day(p.activated_at)}` : `${p.activated_at ? `${day(p.activated_at)} a ` : "Até "}${day(p.ended_at)}`}
              </span>
            </ListLink>
          </li>
        ))}
      </ul>
    </>
  );
}
