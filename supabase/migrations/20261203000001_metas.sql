-- =====================================================================
-- 20261203000001_metas.sql  |  Plataforma Personal Trainer
--
-- METAS DO ALUNO com barra de progresso.
-- O Personal cria as metas de cada aluno; o aluno só VÊ as próprias.
-- O progresso é calculado pelo app com dados que já existem (nada é digitado duas vezes):
--   frequencia → treinos concluídos na semana atual        (meta: target_value treinos/semana)
--   carga      → maior carga registrada no exercício        (meta: target_value kg)
--   medida     → último valor da medida nas avaliações      (start_value = valor na criação da meta)
--   manual     → current_value, atualizado pelo Personal    (unidade livre, ex.: "km", "min")
--
-- Segurança em camadas: GRANT por coluna → RLS → CHECKs. Rode UMA vez no SQL Editor.
-- =====================================================================

do $$ begin
  create type public.goal_kind as enum ('frequencia', 'carga', 'medida', 'manual');
exception when duplicate_object then null;
end $$;

create table if not exists public.student_goals (
  id            uuid primary key default gen_random_uuid(),
  student_id    uuid not null references public.students (id) on delete cascade,
  personal_id   uuid not null references public.profiles (id) on delete cascade,
  kind          public.goal_kind not null,
  title         text not null check (char_length(btrim(title)) between 2 and 120),
  exercise_id   uuid references public.exercises (id) on delete set null,
  metric_id     uuid references public.assessment_metrics (id) on delete set null,
  start_value   numeric(9,2),
  target_value  numeric(9,2) not null check (target_value >= 0),
  current_value numeric(9,2) check (current_value >= 0),
  unit          text check (unit is null or char_length(unit) <= 20),
  due_date      date,
  active        boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
  -- exercise_id (carga) e metric_id (medida) são exigidos pelo app (Zod). Não há CHECK aqui de
  -- propósito: se o exercício/medida for excluído, a meta fica sem referência ("removido") em vez
  -- de impedir a exclusão.
);
comment on table public.student_goals is 'Metas do aluno (criadas pelo Personal). Progresso calculado pelo app.';

create index if not exists student_goals_student_idx on public.student_goals (student_id, active, created_at);

drop trigger if exists set_updated_at on public.student_goals;
create trigger set_updated_at before update on public.student_goals
  for each row execute function private.set_updated_at();

-- ---------------------------- permissões ----------------------------
alter table public.student_goals enable row level security;

-- O Supabase dá ALL em tabela nova para anon/authenticated por padrão: tira tudo e libera só o necessário.
revoke all on public.student_goals from anon, authenticated;
grant select, delete on public.student_goals to authenticated;
grant insert (student_id, personal_id, kind, title, exercise_id, metric_id, start_value, target_value, current_value, unit, due_date)
  on public.student_goals to authenticated;
-- tipo e aluno não mudam depois de criados (para trocar, exclua e crie outra meta)
grant update (title, exercise_id, metric_id, start_value, target_value, current_value, unit, due_date, active)
  on public.student_goals to authenticated;
grant all on public.student_goals to service_role;

drop policy if exists student_goals_select on public.student_goals;
create policy student_goals_select on public.student_goals
  for select to authenticated
  using (private.can_access_student(student_id));

drop policy if exists student_goals_insert on public.student_goals;
create policy student_goals_insert on public.student_goals
  for insert to authenticated
  with check (personal_id = (select auth.uid()) and private.is_personal_of_student(student_id));

drop policy if exists student_goals_update on public.student_goals;
create policy student_goals_update on public.student_goals
  for update to authenticated
  using (personal_id = (select auth.uid()) and private.is_personal_of_student(student_id))
  with check (personal_id = (select auth.uid()) and private.is_personal_of_student(student_id));

drop policy if exists student_goals_delete on public.student_goals;
create policy student_goals_delete on public.student_goals
  for delete to authenticated
  using (personal_id = (select auth.uid()) and private.is_personal_of_student(student_id));
