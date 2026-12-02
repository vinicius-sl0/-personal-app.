  -- =====================================================================
  -- 12_apagar_alunos_teste.sql  |  Plataforma Personal Trainer
  -- Apaga DE VEZ alunos cadastrados para teste, com tudo que é deles:
  -- convites, consentimentos, fichas, treinos feitos, séries, avaliações,
  -- fotos (registro), Feedback, conversa e mensagens, avisos e o login do aluno.
  -- NÃO há como desfazer. Use só com alunos de teste.
  --
  -- PASSO A PASSO (no SQL Editor do Supabase, uma query nova para cada parte)
  --  PARTE 1) Rode só o bloco "PARTE 1" para ver a lista de alunos e copiar os e-mails.
  --  PARTE 2) Cole os e-mails dos alunos de teste na lista marcada com <<< ALTERE
  --           e rode com v_confirmar := false. Nada é apagado: só mostra o que seria
  --           apagado (aba "Messages"/"Notices" do resultado).
  --  PARTE 3) Conferiu? Mude para v_confirmar := true e rode de novo.
  --  PARTE 4) Arquivos (fotos e áudios) não podem ser apagados por SQL: o resultado
  --           mostra os nomes das pastas para apagar em Storage (veja no final).
  -- =====================================================================


  -- ===================== PARTE 1: listar alunos (só leitura) =====================
  select s.full_name as nome, s.email, s.status, s.created_at::date as cadastrado_em,
        (select count(*) from public.workout_sessions ws where ws.student_id = s.id) as treinos_feitos
    from public.students s
  order by s.created_at;


  -- ===================== PARTE 2 e 3: apagar =====================
  do $$
  declare
    v_emails text[] := array[
      'aluno-teste-1@exemplo.com',   -- <<< ALTERE: e-mails dos alunos de TESTE
      'aluno-teste-2@exemplo.com'    -- <<< (um por linha, separados por vírgula)
    ];
    v_confirmar boolean := false;    -- <<< false = só mostra; true = APAGA DE VEZ

    v_students uuid[];
    v_users    uuid[];
    v_convs    uuid[];
    v_n        int;
    r          record;
  begin
    select array_agg(lower(trim(e))) into v_emails from unnest(v_emails) e;

    -- Alunos encontrados
    select array_agg(s.id), array_agg(s.user_id) filter (where s.user_id is not null)
      into v_students, v_users
      from public.students s
    where s.email = any (v_emails);

    if v_students is null then
      raise exception 'Nenhum aluno encontrado com esses e-mails. Confira na PARTE 1.';
    end if;

    -- Nunca apagar o login de quem não é aluno (proteção extra para o Personal)
    select array_agg(p.id) into v_users
      from public.profiles p
    where p.id = any (coalesce(v_users, '{}')) and p.role = 'aluno';

    select array_agg(c.id) into v_convs
      from public.conversations c where c.student_id = any (v_students);

    raise notice '--- Alunos que serão apagados ---';
    for r in select full_name, email, status from public.students where id = any (v_students) loop
      raise notice '% <%> (%)', r.full_name, r.email, r.status;
    end loop;
    for r in select unnest(v_emails) as e except select email from public.students where id = any (v_students) loop
      raise notice 'AVISO: e-mail não encontrado, será ignorado: %', r.e;
    end loop;

    select count(*) into v_n from public.workout_sessions where student_id = any (v_students);
    raise notice 'Treinos feitos: %', v_n;
    select count(*) into v_n from public.messages where conversation_id = any (coalesce(v_convs, '{}'));
    raise notice 'Mensagens: %', v_n;

    raise notice '--- Pastas para apagar depois em Storage ---';
    for r in select unnest(v_students) as id loop
      raise notice 'progress-photos / %', r.id;
    end loop;
    for r in select unnest(coalesce(v_convs, '{}')) as id loop
      raise notice 'chat-attachments / %', r.id;
    end loop;

    if not v_confirmar then
      raise notice '>>> NADA FOI APAGADO. Para apagar, mude v_confirmar para true e rode de novo.';
      return;
    end if;

    -- Avisos do Personal que apontam para esses alunos/conversas
    delete from public.notifications n
    where n.data->>'student_id' = any (select unnest(v_students)::text)
        or n.data->>'conversation_id' = any (select unnest(coalesce(v_convs, '{}'))::text);

    -- O aluno e tudo que é dele (o banco apaga em cascata)
    delete from public.students where id = any (v_students);

    -- Login dos alunos que chegaram a ativar a conta (apaga o perfil junto)
    delete from auth.users where id = any (coalesce(v_users, '{}'));

    raise notice '>>> APAGADO. Agora apague as pastas listadas acima em Storage.';
  end $$;

  -- PARTE 4 — Storage (fotos e áudios):
  --   Supabase → Storage → bucket "progress-photos" → apague a pasta com o código do aluno.
  --   Supabase → Storage → bucket "chat-attachments" → apague a pasta com o código da conversa.
  --   Se a pasta não existir, é porque aquele aluno não enviou fotos/áudios. Tudo bem.
