import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { loadSessionSummary } from "@/lib/session-summary";
import { btnSecondaryCls } from "@/lib/ui";
import { PageHeader } from "@/components/ui/page-header";
import { Scoreboard } from "@/components/ui/scoreboard";
import { ErrorState } from "@/components/ui/states";
import { WorkoutPhoto } from "./workout-photo";

export const metadata = { title: "Treino concluído" };

// Fim do treino: resumo da sessão e foto para compartilhar.
export default async function TreinoConcluidoPage({ params }: { params: Promise<{ sessionId: string }> }) {
  await requireRole("aluno");
  const { sessionId } = await params;
  if (!z.uuid().safeParse(sessionId).success) notFound();

  const { summary, error } = await loadSessionSummary(await createClient(), sessionId);
  if (error) return <ErrorState message={`Seu treino foi salvo, mas não foi possível carregar o resumo: ${error}`} />;
  if (!summary) notFound();

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader eyebrow={summary.dateLabel} title="Treino concluído!" description={`${summary.name} · check-out feito, bom trabalho.`} />
      {summary.stats.length > 0 && <Scoreboard label="Resumo do treino" items={summary.stats} />}
      {summary.stats.some((s) => s.label === "Calorias") && (
        <p className="mt-2 text-xs text-muted">As calorias são uma aproximação, não uma medição.</p>
      )}
      <div className="mt-6 space-y-3">
        <WorkoutPhoto summary={summary} />
        <Link href="/aluno/treinos/historico" className={`${btnSecondaryCls} !h-12 w-full`}>
          Ver minha frequência
        </Link>
      </div>
    </div>
  );
}
