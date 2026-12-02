-- =====================================================================
-- 11_trocar_email_personal.sql  |  Plataforma Personal Trainer
-- Troca o e-mail de login do Personal (ex.: do e-mail de testes para o
-- e-mail definitivo do Personal). A conta continua a mesma: exercícios,
-- alunos, fichas e configurações ficam onde estão.
--
-- PASSO A PASSO
--  1) Saia da conta do Personal em todos os aparelhos (desliga os avisos no celular).
--  2) Edite as linhas marcadas com <<< ALTERE
--  3) Rode este script no SQL Editor do Supabase (query nova)
--  4) No site, use "Esqueci minha senha" com o e-mail NOVO para o Personal
--     criar a própria senha.
-- =====================================================================
do $$
declare
  v_email_antigo text := 'seu-email-de-teste@gmail.com';  -- <<< ALTERE (e-mail usado hoje)
  v_email_novo   text := 'email-do-personal@gmail.com';   -- <<< ALTERE (e-mail definitivo)
  v_nome         text := null;  -- <<< opcional: nome completo do Personal (null = não muda)
  v_cref         text := null;  -- <<< opcional: CREF, ex.: '000000-G/CE' (null = não muda)
  v_id uuid;
begin
  v_email_antigo := lower(trim(v_email_antigo));
  v_email_novo   := lower(trim(v_email_novo));

  select p.id into v_id
    from public.profiles p
   where p.email = v_email_antigo and p.role = 'personal';
  if v_id is null then
    raise exception 'Nenhum Personal com o e-mail %.', v_email_antigo;
  end if;

  if exists (select 1 from auth.users where lower(email) = v_email_novo)
     or exists (select 1 from public.profiles where email = v_email_novo) then
    raise exception 'O e-mail % já está em uso por outra conta.', v_email_novo;
  end if;

  -- Login (Supabase Auth)
  update auth.users
     set email = v_email_novo,
         email_confirmed_at = coalesce(email_confirmed_at, now()),
         email_change = '',
         email_change_token_new = '',
         email_change_token_current = '',
         updated_at = now()
   where id = v_id;

  update auth.identities
     set identity_data = jsonb_set(identity_data, '{email}', to_jsonb(v_email_novo)),
         updated_at = now()
   where user_id = v_id and provider = 'email';

  -- Perfil do app
  update public.profiles
     set email = v_email_novo,
         full_name = coalesce(v_nome, full_name)
   where id = v_id;

  if v_cref is not null then
    update public.personal_profiles set cref = v_cref where profile_id = v_id;
  end if;

  raise notice 'Pronto: login do Personal agora é %.', v_email_novo;
end $$;
