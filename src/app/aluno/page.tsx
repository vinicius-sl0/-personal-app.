import Link from "next/link";
import { InstallAppCard } from "@/components/pwa/install-app";
import { ArrowRight, Camera, CheckCircle2, Dumbbell, MessageSquareText, MessagesSquare, Play } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth";
import { isMinor } from "@/lib/utils";
import { todayIso } from "@/lib/assessment";
import { loadSeries } from "@/lib/assessment-data";
import { formatClock, localDate, WEEKDAYS } from "@/lib/attendance";
import { currentWeekStart } from "@/lib/feedback";
import { unreadConversationIds } from "@/lib/chat-data";
import { formatMessageTime, messagePreview, type ChatMessage } from "@/lib/chat";
import { btnPrimaryCls, btnSecondaryCls, cardCls } from "@/lib/ui";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { loadTrainingOverview, pickBodySeries } from "@/lib/training-overview";
import WeekStats from "@/components/training/week-stats";
import WeekBars from "@/components/training/week-bars";
import BodyProgress from "@/components/training/body-progress";
import RecentSessions from "@/components/training/recent-sessions";
import LoadProgress from "@/components/training/load-progress";
import WorkoutSplit from "@/components/training/workout-split";
import GoalsCard from "@/components/training/goals-card";
import { loadGoals } from "@/lib/goals-data";
import TermsForm from "./terms-form";
import Motto from "@/components/motto";

export const metadata = { title: "Início" };

export default async function AlunoHome() {
  const profile = await requireRole("aluno");
  const supabase = await createClient();

  // A RLS devolve apenas o cadastro do próprio aluno.
  const { data: student } = await supabase
    .from("students")
    .select("id, status, birth_date, training_days, start_date")
    .maybeSingle();

  if (student?.status === "convidado") {
    return (
      <div className="mx-auto max-w-xl">
        <PageHeader title="Falta pouco" description="Para liberar seu acesso, aceite os consentimentos abaixo." />
        <Card>
          <TermsForm minor={isMinor(student.birth_date)} />
        </Card>
      </div>
    );
  }
  if (!student) return <p className="text-sm text-muted">Cadastro de aluno não encontrado.</p>;

  const today = todayIso();
  const weekStart = currentWeekStart();

  const [planRes, sessionsRes, feedbackRes, convRes, seriesRes, unread, overview, goalsRes] = await Promise.all([
    // A RLS só devolve a ficha ATIVA do aluno.
    supabase.from("workout_plans").select("id, name, workouts(id, name, position, workout_exercises(count))").eq("status", "ativo").maybeSingle(),
    supabase
      .from("workout_sessions")
      .select("id, workout_id, workout_name_snapshot, started_at, finished_at, status")
      .order("started_at", { ascending: false })
      .limit(20),
    supabase.from("weekly_checkins").select("id, submitted_at, personal_reply, replied_at").eq("student_id", student.id).eq("week_start", weekStart).maybeSingle(),
    supabase.from("conversations").select("id, personal_id").maybeSingle(),
    loadSeries(supabase, student.id),
    unreadConversationIds(supabase, profile.id),
    loadTrainingOverview(supabase, student),
    loadGoals(supabase, student.id, { activeOnly: true }),
  ]);

  const plan = planRes.data;
  const workouts = (plan?.workouts ?? []).slice().sort((a, b) => a.position - b.position);
  const sessions = sessionsRes.data ?? [];

  // Treino de hoje / próximo treino (sequência A → B → C...)
  const todays = sessions.filter((s) => localDate(s.started_at) === today);
  const inProgress = todays.find((s) => s.status === "em_andamento");
  const doneToday = todays.find((s) => s.status === "concluida");
  const lastDone = sessions.find((s) => s.status === "concluida" && workouts.some((w) => w.id === s.workout_id));
  const lastIdx = lastDone ? workouts.findIndex((w) => w.id === lastDone.workout_id) : -1;
  const next = workouts.length ? workouts[(lastIdx + 1) % workouts.length] : null;
  const nextCount = next?.workout_exercises?.[0]?.count ?? 0;

  const isTrainingDay = student.training_days.includes(WEEKDAYS[(new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7].value);

  // Avaliação: peso, % gordura, massa magra/muscular e cintura (só as já medidas)
  const bodySeries = pickBodySeries(seriesRes.series);

  // Mensagens recentes
  const conv = convRes.data;
  const { data: messages } = conv
    ? await supabase
        .from("messages")
        .select("id, sender_id, type, body, media_duration_s, created_at, deleted_at")
        .eq("conversation_id", conv.id)
        .order("created_at", { ascending: false })
        .limit(3)
    : { data: [] as (Pick<ChatMessage, "id" | "sender_id" | "type" | "body" | "media_duration_s" | "created_at" | "deleted_at">)[] };
  const hasUnread = conv ? unread.has(conv.id) : false;

  const hour = Number(new Date().toLocaleTimeString("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit" }));
  const greeting = hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
  const dateLabel = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "numeric", month: "long" });
  const feedback = feedbackRes.data;

  return (
    <>
      <PageHeader eyebrow={dateLabel} title={`${greeting}, ${profile.full_name.split(" ")[0]}!`} description={<Motto className="mt-2" />} />

      <div className="mb-6 empty:hidden">
        <InstallAppCard />
      </div>

      {/* TREINO DE HOJE */}
      <section
        aria-label="Treino de hoje"
        className="theme-dark relative overflow-hidden rounded-3xl border border-line bg-surface p-6 sm:p-8"
      >
        <div className="relative flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="font-display text-sm font-semibold text-brand-ink">
              {inProgress ? "Treinando agora" : doneToday ? "Treino de hoje" : "Próximo treino"}
            </p>
            {!plan || !next ? (
              <>
                <p className="mt-2 text-2xl font-bold">Sua ficha ainda não está pronta</p>
                <p className="mt-1 text-sm text-soft">Seu Personal vai publicar seu treino em breve.</p>
              </>
            ) : inProgress ? (
              <>
                <p className="mt-2 text-3xl font-bold">{inProgress.workout_name_snapshot}</p>
                <p className="mt-1 text-sm text-soft">Check-in às {formatClock(inProgress.started_at)} · não esqueça do check-out no fim</p>
              </>
            ) : doneToday ? (
              <>
                <p className="mt-2 flex items-center gap-2 text-3xl font-bold">
                  <CheckCircle2 aria-hidden className="size-7 animate-pop text-emerald-400" /> Concluído!
                </p>
                <p className="mt-1 text-sm text-soft">
                  {doneToday.workout_name_snapshot} · {formatClock(doneToday.started_at)} → {formatClock(doneToday.finished_at)}. Próximo:{" "}
                  <strong className="text-ink">{next.name}</strong>
                </p>
              </>
            ) : (
              <>
                <p className="mt-2 text-3xl font-bold">{next.name}</p>
                <p className="mt-1 text-sm text-soft">
                  {nextCount} {nextCount === 1 ? "exercício" : "exercícios"} · {plan.name}
                  {student.training_days.length > 0 && (isTrainingDay ? " · hoje é dia de treino" : " · hoje é dia de descanso")}
                </p>
              </>
            )}
          </div>
          {plan && next && (
            <div className="flex flex-col gap-2 sm:flex-row">
              {inProgress?.workout_id ? (
                <Link href={`/aluno/treinos/${inProgress.workout_id}/executar`} className={`${btnPrimaryCls} sm:!w-auto sm:px-6`}>
                  <Play aria-hidden className="size-4" /> Continuar treino
                </Link>
              ) : !doneToday ? (
                <Link href={`/aluno/treinos/${next.id}/executar`} className={`${btnPrimaryCls} sm:!w-auto sm:px-6`}>
                  <Play aria-hidden className="size-4" /> Fazer check-in
                </Link>
              ) : (
                <Link href={`/aluno/treinos/concluido/${doneToday.id}`} className={btnSecondaryCls}>
                  <Camera aria-hidden className="size-4" /> Resumo e foto
                </Link>
              )}
              <Link href="/aluno/treinos" className={btnSecondaryCls}>
                Ver ficha
              </Link>
            </div>
          )}
        </div>
      </section>

      {!feedback && student.status === "ativo" && (
        <Link
          href="/aluno/feedback"
          className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-brand/40 bg-brand-soft px-4 py-3 text-sm transition hover:brightness-110"
        >
          <span>
            <strong>Feedback da semana pendente.</strong> Conte como foi sua semana para o seu Personal.
          </span>
          <ArrowRight aria-hidden className="size-4 shrink-0 text-brand-ink" />
        </Link>
      )}

      <div className="mt-4">
        <WeekStats week={overview.week} prev={overview.prevWeek} summary={overview.summary} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <WeekBars days={overview.days} summary={overview.summary} href="/aluno/treinos/historico" />
        <BodyProgress series={bodySeries} href="/aluno/avaliacoes" />
      </div>

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-[1.5fr_1fr]">
        <RecentSessions sessions={overview.recent} />
        {/* FICHA ATUAL */}
        <Card>
          <CardHeader icon={<Dumbbell className="size-4" />} title="Minha ficha" description={plan?.name ?? "Nenhuma ficha ativa"} />
          {workouts.length === 0 ? (
            <p className="text-sm text-muted">Assim que seu Personal publicar a ficha, seus treinos aparecem aqui.</p>
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2">
              {workouts.map((w) => {
                const n = w.workout_exercises?.[0]?.count ?? 0;
                const isNext = !doneToday && !inProgress && w.id === next?.id;
                return (
                  <li key={w.id}>
                    <Link
                      href={`/aluno/treinos/${w.id}`}
                      className={`${cardCls} flex items-center justify-between gap-2 p-3 transition hover:border-line-strong ${isNext ? "border-brand/50" : ""}`}
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{w.name}</span>
                        <span className="text-xs text-muted">
                          {n} {n === 1 ? "exercício" : "exercícios"}
                        </span>
                      </span>
                      {isNext && <Badge tone="brand">Próximo</Badge>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="mt-5 border-t border-line pt-4">
            <p className="mb-3 text-sm font-medium">Treinos feitos nos últimos 30 dias</p>
            <WorkoutSplit split={overview.split} />
          </div>
        </Card>
      </div>

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
        <GoalsCard
          goals={goalsRes.goals}
          celebrateWeek={weekStart}
          emptyText={goalsRes.error ? "Não foi possível carregar as metas agora." : "Seu Personal ainda não definiu metas para você."}
        />
        <LoadProgress loads={overview.loads} />
        {/* FEEDBACK SEMANAL */}
        <Card>
          <CardHeader icon={<MessageSquareText className="size-4" />} title="Feedback semanal" />
          {!feedback ? (
            <>
              <Badge tone="warning">Não enviado</Badge>
              <p className="mt-3 text-sm text-muted">Leva 1 minuto e ajuda seu Personal a ajustar seu treino.</p>
              <Link href="/aluno/feedback" className={`${btnSecondaryCls} mt-4 w-full`}>
                Responder agora
              </Link>
            </>
          ) : feedback.replied_at ? (
            <>
              <Badge tone="success">Respondido pelo Personal</Badge>
              {feedback.personal_reply && (
                <p className="mt-3 line-clamp-3 rounded-xl bg-subtle p-3 text-sm italic text-soft">“{feedback.personal_reply}”</p>
              )}
              <Link href="/aluno/feedback" className="mt-3 inline-block text-sm font-medium text-brand-ink hover:underline">
                Ver resposta
              </Link>
            </>
          ) : (
            <>
              <Badge tone="info">Enviado · aguardando resposta</Badge>
              <p className="mt-3 text-sm text-muted">Enviado {formatMessageTime(feedback.submitted_at)}.</p>
              <Link href="/aluno/feedback" className="mt-3 inline-block text-sm font-medium text-brand-ink hover:underline">
                Ver meu feedback
              </Link>
            </>
          )}
        </Card>
        {/* MENSAGENS */}
        <Card>
          <CardHeader
            icon={<MessagesSquare className="size-4" />}
            title="Mensagens"
            action={hasUnread ? <Badge tone="brand" dot>Nova</Badge> : undefined}
          />
          {(messages ?? []).length === 0 ? (
            <p className="text-sm text-muted">Nenhuma mensagem ainda. Mande um oi para o seu Personal!</p>
          ) : (
            <ul className="space-y-2">
              {(messages ?? []).map((m) => {
                const mine = m.sender_id === profile.id;
                return (
                  <li key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                    <span
                      className={`max-w-[85%] truncate rounded-2xl px-3 py-2 text-sm ${
                        mine ? "rounded-br-sm bg-brand text-brand-contrast" : "rounded-bl-sm bg-subtle-strong text-ink"
                      }`}
                    >
                      {m.deleted_at ? <em className="opacity-70">Mensagem apagada</em> : messagePreview(m)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          <Link href="/aluno/mensagens" className={`${btnSecondaryCls} mt-4 w-full`}>
            Abrir conversa
          </Link>
        </Card>
      </div>
    </>
  );
}
