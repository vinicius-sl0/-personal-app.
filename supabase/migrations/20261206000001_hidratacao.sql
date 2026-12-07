-- =====================================================================
-- 20261206000001_hidratacao.sql  |  Plataforma Personal Trainer
--
-- NUTRIÇÃO — ETAPA 1: HIDRATAÇÃO
--   hydration_goals → meta diária de água de cada aluno (só o PERSONAL define)
--   water_logs      → cada copo registrado pelo ALUNO (o "zerar" do dia é natural: o dia novo
--                     começa sem registros; o histórico continua guardado)
--   profiles.water_* → lembretes de água escolhidos pelo próprio ALUNO (horários, descanso, frase)
--   private.send_water_reminders() → roda de hora em hora pelo pg_cron (já ligado na 20261003000002)
--
-- Segurança em camadas: GRANT por coluna → RLS → CHECKs. Fuso: America/Sao_Paulo.
-- Rode UMA vez no SQL Editor. Depois: rode de novo o scripts/08_testes_permissoes.sql.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Meta diária (definida pelo Personal)
-- ---------------------------------------------------------------------
create table if not exists public.hydration_goals (
  student_id  uuid primary key references public.students (id) on delete cascade,
  personal_id uuid not null references public.profiles (id) on delete cascade,
  goal_ml     integer not null check (goal_ml between 500 and 10000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
comment on table public.hydration_goals is 'Meta diária de água do aluno (ml), definida pelo Personal.';

drop trigger if exists set_updated_at on public.hydration_goals;
create trigger set_updated_at before update on public.hydration_goals
  for each row execute function private.set_updated_at();

alter table public.hydration_goals enable row level security;
revoke all on public.hydration_goals from anon, authenticated;
grant select, delete on public.hydration_goals to authenticated;
grant insert (student_id, personal_id, goal_ml) on public.hydration_goals to authenticated;
grant update (goal_ml) on public.hydration_goals to authenticated;
grant all on public.hydration_goals to service_role;

drop policy if exists hydration_goals_select on public.hydration_goals;
create policy hydration_goals_select on public.hydration_goals
  for select to authenticated
  using (private.can_access_student(student_id));

drop policy if exists hydration_goals_insert on public.hydration_goals;
create policy hydration_goals_insert on public.hydration_goals
  for insert to authenticated
  with check (personal_id = (select auth.uid()) and private.is_personal_of_student(student_id));

drop policy if exists hydration_goals_update on public.hydration_goals;
create policy hydration_goals_update on public.hydration_goals
  for update to authenticated
  using (personal_id = (select auth.uid()) and private.is_personal_of_student(student_id))
  with check (personal_id = (select auth.uid()) and private.is_personal_of_student(student_id));

drop policy if exists hydration_goals_delete on public.hydration_goals;
create policy hydration_goals_delete on public.hydration_goals
  for delete to authenticated
  using (personal_id = (select auth.uid()) and private.is_personal_of_student(student_id));

-- ---------------------------------------------------------------------
-- 2. Registros de água (feitos pelo aluno)
-- ---------------------------------------------------------------------
create table if not exists public.water_logs (
  id         uuid primary key default gen_random_uuid(), -- o app gera no navegador: "tentar de novo" não duplica
  student_id uuid not null references public.students (id) on delete cascade,
  amount_ml  integer not null check (amount_ml between 10 and 3000),
  logged_at  timestamptz not null default now(),          -- sempre o relógio do banco
  created_at timestamptz not null default now()
);
comment on table public.water_logs is 'Água registrada pelo aluno (um registro por copo/garrafa).';

create index if not exists water_logs_student_idx on public.water_logs (student_id, logged_at desc);

alter table public.water_logs enable row level security;
revoke all on public.water_logs from anon, authenticated;
grant select, delete on public.water_logs to authenticated;
grant insert (id, student_id, amount_ml) on public.water_logs to authenticated;
grant all on public.water_logs to service_role;

drop policy if exists water_logs_select on public.water_logs;
create policy water_logs_select on public.water_logs
  for select to authenticated
  using (private.can_access_student(student_id));

-- só o próprio aluno registra (o Personal acompanha, não registra por ele)
drop policy if exists water_logs_insert on public.water_logs;
create policy water_logs_insert on public.water_logs
  for insert to authenticated
  with check (private.is_own_student(student_id));

-- desfazer: só o próprio aluno, e só registros das últimas 48 h (o histórico antigo fica preservado)
drop policy if exists water_logs_delete on public.water_logs;
create policy water_logs_delete on public.water_logs
  for delete to authenticated
  using (private.is_own_student(student_id) and logged_at > now() - interval '48 hours');

-- Registrou água: lembretes de água ainda não lidos saem do contador do sino.
create or replace function private.water_logs_clear_reminders()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.notifications n
     set read_at = now()
    from public.students s
   where s.id = new.student_id
     and n.user_id = s.user_id
     and n.type = 'lembrete'
     and n.data ->> 'kind' = 'agua'
     and n.read_at is null;
  return new;
end;
$$;
revoke execute on function private.water_logs_clear_reminders() from public, anon, authenticated;

drop trigger if exists water_logs_clear_reminders on public.water_logs;
create trigger water_logs_clear_reminders after insert on public.water_logs
  for each row execute function private.water_logs_clear_reminders();

-- ---------------------------------------------------------------------
-- 3. Lembretes de água (preferências do ALUNO, no próprio perfil)
-- ---------------------------------------------------------------------
alter table public.profiles
  add column if not exists water_reminder_enabled boolean    not null default true,
  add column if not exists water_reminder_hours   smallint[] not null default '{9,12,15,18}',
  add column if not exists water_quiet_start      smallint   not null default 22,
  add column if not exists water_quiet_end        smallint   not null default 7,
  add column if not exists water_reminder_message text;

create or replace function private.water_hours_ok(p smallint[])
returns boolean
language sql immutable set search_path = ''
as $$
  select cardinality(p) <= 24
     and coalesce((select bool_and(h between 0 and 23) from unnest(p) as h), true)
$$;

alter table public.profiles drop constraint if exists profiles_water_reminder_ck;
alter table public.profiles
  add constraint profiles_water_reminder_ck check (
    private.water_hours_ok(water_reminder_hours)
    and water_quiet_start between 0 and 23
    and water_quiet_end between 0 and 23
    and (water_reminder_message is null or char_length(btrim(water_reminder_message)) between 3 and 120)
  );

comment on column public.profiles.water_reminder_hours is 'Aluno: horas dos lembretes de água (0 a 23, America/Sao_Paulo).';
comment on column public.profiles.water_quiet_start is 'Aluno: início do descanso (sem lembretes). Igual ao fim = sem descanso.';
comment on column public.profiles.water_quiet_end is 'Aluno: fim do descanso (hora em que os lembretes voltam).';
comment on column public.profiles.water_reminder_message is 'Aluno: frase do lembrete (vazio = frase padrão).';

grant update (water_reminder_enabled, water_reminder_hours, water_quiet_start, water_quiet_end, water_reminder_message)
  on public.profiles to authenticated;

-- A hora cai no período de descanso? (descanso que atravessa a meia-noite, ex.: 22h → 7h)
create or replace function private.in_quiet_hours(p_hour int, p_start int, p_end int)
returns boolean
language sql immutable set search_path = ''
as $$
  select case
    when p_start = p_end then false
    when p_start < p_end then p_hour >= p_start and p_hour < p_end
    else p_hour >= p_start or p_hour < p_end
  end
$$;

create or replace function private.send_water_reminders(p_force boolean default false)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_now   timestamp   := now() at time zone 'America/Sao_Paulo';
  v_today date        := (now() at time zone 'America/Sao_Paulo')::date;
  v_start timestamptz := (now() at time zone 'America/Sao_Paulo')::date::timestamp at time zone 'America/Sao_Paulo';
  v_hour  int         := extract(hour from v_now)::int;
  v_sent  integer     := 0;
  r       record;
begin
  for r in
    select s.id, s.user_id, p.water_reminder_message as msg
      from public.students s
      join public.profiles p on p.id = s.user_id
      left join public.hydration_goals g on g.student_id = s.id
     where s.status = 'ativo'
       and (s.start_date is null or s.start_date <= v_today)
       and p.water_reminder_enabled
       and (p_force or (
             v_hour = any (p.water_reminder_hours)
             and not private.in_quiet_hours(v_hour, p.water_quiet_start, p.water_quiet_end)))
       -- meta do dia já batida? não incomoda mais
       and (g.goal_ml is null or coalesce((
             select sum(w.amount_ml) from public.water_logs w
              where w.student_id = s.id and w.logged_at >= v_start), 0) < g.goal_ml)
       -- no máximo 1 por hora
       and not exists (
         select 1 from public.notifications n
          where n.user_id = s.user_id and n.type = 'lembrete'
            and n.data ->> 'kind' = 'agua'
            and n.data ->> 'date' = v_today::text
            and n.data ->> 'hour' = v_hour::text
       )
  loop
    -- o lembrete anterior ainda não lido sai do contador (não acumula 5 avisos iguais)
    update public.notifications n
       set read_at = now()
     where n.user_id = r.user_id and n.type = 'lembrete'
       and n.data ->> 'kind' = 'agua' and n.read_at is null;

    perform private.notify(
      r.user_id, 'lembrete', 'Hora de beber água',
      coalesce(nullif(btrim(r.msg), ''), 'Está na hora de se hidratar! Não esqueça de beber água.'),
      jsonb_build_object('kind', 'agua', 'date', v_today, 'hour', v_hour), '/aluno/nutricao');
    v_sent := v_sent + 1;
  end loop;
  return v_sent;
end;
$$;

revoke execute on function private.send_water_reminders(boolean) from public, anon, authenticated;

do $$
begin
  perform cron.unschedule(j.jobid) from cron.job j where j.jobname = 'lembrete-agua';
  perform cron.schedule('lembrete-agua', '0 * * * *', 'select private.send_water_reminders()');
end
$$;
