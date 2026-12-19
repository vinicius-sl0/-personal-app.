-- =====================================================================
-- 20261219000001_primeiros_passos.sql
-- Guia "Primeiros passos" do Personal: guarda o que NÃO dá para descobrir pelos dados.
-- (Aluno criado, ficha montada e ficha publicada o app já sabe olhando as tabelas.)
--
-- COMO RODAR: SQL Editor do Supabase, uma query nova, cole tudo e clique em Run.
-- Enquanto não rodar, o app funciona normalmente, só sem o guia.
-- =====================================================================
begin;

alter table public.personal_profiles
  add column if not exists onboarding_student_view_at timestamptz,
  add column if not exists onboarding_dismissed_at    timestamptz;

comment on column public.personal_profiles.onboarding_student_view_at is 'Primeira vez que o Personal abriu "Ver como aluno".';
comment on column public.personal_profiles.onboarding_dismissed_at is 'Quando o Personal pulou o guia de primeiros passos.';

-- Só o próprio Personal altera (a policy personal_profiles_update_self já restringe a linha).
grant update (onboarding_student_view_at, onboarding_dismissed_at) on public.personal_profiles to authenticated;

commit;
