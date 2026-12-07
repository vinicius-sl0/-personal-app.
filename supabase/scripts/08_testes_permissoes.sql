  -- =====================================================================
  -- 08_testes_permissoes.sql  |  Plataforma Personal Trainer
  --
  -- Simula usuários reais (2 Personais, 4 alunos, usuário sem perfil, anônimo) e
  -- tenta acessos permitidos E proibidos. Ao final devolve uma tabela:
  --   status = OK      -> o comportamento foi o esperado
  --   status = FALHOU  -> ha um problema de seguranca/regra: me envie a linha
  --
  -- SEGURO: tudo roda dentro de um bloco que é DESFEITO no final. Nenhum usuário,
  -- aluno ou dado de teste permanece no banco. Não mexe nos seus dados reais.
  -- Rode DEPOIS dos scripts 01 a 04 (o 05 é opcional).
  -- =====================================================================

  -- ---- ferramentas temporárias (somem ao fim da sessão) ----------------
  create or replace function pg_temp.r(p_ok boolean, p_desc text, p_detail text default null)
  returns jsonb
  language sql
  as $f$
    select jsonb_build_object('ok', coalesce(p_ok, false), 'desc', p_desc, 'detail', p_detail)
  $f$;

  -- Executa um SQL "como" um usuário do app (p_uid) ou como anônimo (p_uid nulo).
  -- Devolve: n = valor da 1ª coluna do resultado (use count(*)), err = mensagem de erro (se houver).
  create or replace function pg_temp.exec_as(p_uid uuid, p_sql text, out n bigint, out err text)
  language plpgsql
  as $f$
  declare
    v_orig text := current_setting('test.orig_role');
  begin
    execute format('set local role %I', v_orig);
    if p_uid is null then
      perform set_config('request.jwt.claims', '{"role":"anon"}', true);
      perform set_config('request.jwt.claim.sub', '', true);
      perform set_config('request.jwt.claim.role', 'anon', true);
      execute 'set local role anon';
    else
      perform set_config('request.jwt.claims',
                        json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', p_uid::text, true);
      perform set_config('request.jwt.claim.role', 'authenticated', true);
      execute 'set local role authenticated';
    end if;

    begin
      execute p_sql into n;
    exception when others then
      n := null;
      err := sqlerrm;
    end;

    execute format('set local role %I', v_orig);
  end;
  $f$;

  -- Igual ao exec_as, mas para comandos que NÃO devolvem linhas (ex.: insert sem "returning",
  -- quando o usuário não tem permissão de ler a tabela). Devolve só a mensagem de erro (ou nulo).
  create or replace function pg_temp.run_as(p_uid uuid, p_sql text, out err text)
  language plpgsql
  as $f$
  declare
    v_orig text := current_setting('test.orig_role');
  begin
    execute format('set local role %I', v_orig);
    if p_uid is null then
      perform set_config('request.jwt.claims', '{"role":"anon"}', true);
      perform set_config('request.jwt.claim.sub', '', true);
      perform set_config('request.jwt.claim.role', 'anon', true);
      execute 'set local role anon';
    else
      perform set_config('request.jwt.claims',
                        json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', p_uid::text, true);
      perform set_config('request.jwt.claim.role', 'authenticated', true);
      execute 'set local role authenticated';
    end if;

    begin
      execute p_sql;
    exception when others then
      err := sqlerrm;
    end;

    execute format('set local role %I', v_orig);
  end;
  $f$;

  drop table if exists pg_temp.teste_resultado;
  create temp table teste_resultado (n int, status text, teste text, detalhe text);

  -- ---- os testes -------------------------------------------------------
  do $test$
  declare
    v_res  jsonb := '[]'::jsonb;
    v_step text  := 'inicio';
    v_r    record;
    v_ok   boolean;
    v_tmp  text;
    v_tmp2 text;
    v_n2   int;

    -- usuários (auth.users.id)
    v_p1 uuid := gen_random_uuid();  v_p2 uuid := gen_random_uuid();
    v_ua uuid := gen_random_uuid();  v_ub uuid := gen_random_uuid();
    v_uc uuid := gen_random_uuid();  v_ud uuid := gen_random_uuid();
    v_ux uuid := gen_random_uuid();
    -- alunos (students.id): A,B = Personal 1 | C = Personal 2 | D = Personal 1 (sem consentimentos)
    v_sa uuid := gen_random_uuid();  v_sb uuid := gen_random_uuid();
    v_sc uuid := gen_random_uuid();  v_sd uuid := gen_random_uuid();
    -- exercícios
    v_ex1 uuid := gen_random_uuid(); v_ex2 uuid := gen_random_uuid(); v_ex3 uuid := gen_random_uuid();
    v_exg uuid := gen_random_uuid(); v_exg2 uuid := gen_random_uuid();
    -- treinos
    v_plan_a uuid := gen_random_uuid(); v_plan_b uuid := gen_random_uuid(); v_plan_c uuid := gen_random_uuid();
    v_tpl uuid := gen_random_uuid();    v_draft_a uuid := gen_random_uuid();
    v_wa uuid := gen_random_uuid();  v_wb uuid := gen_random_uuid();  v_wd uuid := gen_random_uuid();
    v_wea1 uuid := gen_random_uuid(); v_wea2 uuid := gen_random_uuid();
    v_web uuid := gen_random_uuid();  v_wed uuid := gen_random_uuid();
    v_sess_a uuid := gen_random_uuid(); v_sess_b uuid := gen_random_uuid();
    -- avaliações, fotos, check-ins
    v_m_g uuid := gen_random_uuid();  v_m_p1 uuid := gen_random_uuid(); v_m_p2 uuid := gen_random_uuid();
    v_asm_a uuid := gen_random_uuid(); v_asm_b uuid := gen_random_uuid();
    v_set_a uuid := gen_random_uuid(); v_set_b uuid := gen_random_uuid();
    v_ck_a uuid := gen_random_uuid();  v_ck_b uuid := gen_random_uuid();
    -- chat
    v_conv_a uuid; v_conv_b uuid; v_conv_c uuid; v_conv_d uuid;
    v_msg_a uuid;
    v_goal uuid;
    v_week date := date_trunc('week', current_date)::date;
  begin
    perform set_config('test.orig_role', current_user, true);

    begin  -- bloco interno: tudo aqui dentro é desfeito no final
      -- =================================================================
      -- FIXTURES (criadas como administrador)
      -- =================================================================
      v_step := 'fixtures: usuarios';
      insert into auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data,
                              email_confirmed_at, created_at, updated_at)
      values
        (v_p1, 'authenticated', 'authenticated', 'p1@teste.invalid', '{}'::jsonb, '{}'::jsonb, now(), now(), now()),
        (v_p2, 'authenticated', 'authenticated', 'p2@teste.invalid', '{}'::jsonb, '{}'::jsonb, now(), now(), now()),
        -- usuário sem perfil, tentando "se declarar" personal pelo user_metadata (deve ser ignorado)
        (v_ux, 'authenticated', 'authenticated', 'x@teste.invalid', '{}'::jsonb, '{"role":"personal"}'::jsonb, now(), now(), now());

      insert into public.profiles (id, role, full_name, email) values
        (v_p1, 'personal', 'Personal Um',   'p1@teste.invalid'),
        (v_p2, 'personal', 'Personal Dois', 'p2@teste.invalid');

      v_step := 'fixtures: alunos e convites';
      insert into public.students (id, personal_id, full_name, email) values
        (v_sa, v_p1, 'Aluno A', 'a@teste.invalid'),
        (v_sb, v_p1, 'Aluno B', 'b@teste.invalid'),
        (v_sc, v_p2, 'Aluno C', 'c@teste.invalid'),
        (v_sd, v_p1, 'Aluno D', 'd@teste.invalid');

      insert into public.student_invites (student_id, token_hash) values
        (v_sa, 'h-' || v_sa::text), (v_sb, 'h-' || v_sb::text),
        (v_sc, 'h-' || v_sc::text), (v_sd, 'h-' || v_sd::text);

      -- o trigger on_auth_user_created cria o perfil e vincula o aluno ao convite
      insert into auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data,
                              email_confirmed_at, created_at, updated_at)
      values
        (v_ua, 'authenticated', 'authenticated', 'a@teste.invalid', jsonb_build_object('role', 'aluno', 'student_id', v_sa), '{}'::jsonb, now(), now(), now()),
        (v_ub, 'authenticated', 'authenticated', 'b@teste.invalid', jsonb_build_object('role', 'aluno', 'student_id', v_sb), '{}'::jsonb, now(), now(), now()),
        (v_uc, 'authenticated', 'authenticated', 'c@teste.invalid', jsonb_build_object('role', 'aluno', 'student_id', v_sc), '{}'::jsonb, now(), now(), now()),
        (v_ud, 'authenticated', 'authenticated', 'd@teste.invalid', jsonb_build_object('role', 'aluno', 'student_id', v_sd), '{}'::jsonb, now(), now(), now());

      v_step := 'fixtures: consentimentos';
      -- A, B, C aceitam os 3 consentimentos obrigatórios (D não aceita nenhum)
      insert into public.consents (user_id, student_id, type, version)
      select x.u, x.s, t, '1.0'
        from (values (v_ua, v_sa), (v_ub, v_sb), (v_uc, v_sc)) as x(u, s)
        cross join unnest(array['termos_uso', 'politica_privacidade', 'dados_saude']::public.consent_type[]) as t;
      -- somente A autoriza fotos de evolução
      insert into public.consents (user_id, student_id, type, version)
      values (v_ua, v_sa, 'fotos_evolucao', '1.0');

      select id into v_conv_a from public.conversations where student_id = v_sa;
      select id into v_conv_b from public.conversations where student_id = v_sb;
      select id into v_conv_c from public.conversations where student_id = v_sc;
      select id into v_conv_d from public.conversations where student_id = v_sd;

      insert into public.student_private_notes (student_id, personal_id, note)
      values (v_sa, v_p1, 'nota privada do Personal 1 sobre A');

      v_step := 'fixtures: exercicios e treinos';
      insert into public.exercises (id, owner_id, name) values
        (v_ex1,  v_p1,  'ZZ Ex P1 usado'),
        (v_ex2,  v_p1,  'ZZ Ex P1 nao usado por A'),
        (v_ex3,  v_p2,  'ZZ Ex P2'),
        (v_exg,  null,  'ZZ Ex Global usado por A'),
        (v_exg2, null,  'ZZ Ex Global so em rascunho');

      insert into public.workout_plans (id, personal_id, student_id, name, status) values
        (v_plan_a, v_p1, v_sa, 'Plano A', 'ativo'),
        (v_plan_b, v_p1, v_sb, 'Plano B', 'ativo'),
        (v_plan_c, v_p2, v_sc, 'Plano C', 'ativo');
      insert into public.workout_plans (id, personal_id, student_id, name, status)
      values (v_draft_a, v_p1, v_sa, 'Rascunho A', 'rascunho');
      insert into public.workout_plans (id, personal_id, name, is_template, status)
      values (v_tpl, v_p1, 'Modelo P1', true, 'rascunho');

      insert into public.workouts (id, plan_id, name, position) values
        (v_wa, v_plan_a,  'Treino A',  1),
        (v_wb, v_plan_b,  'Treino B',  1),
        (v_wd, v_draft_a, 'Rascunho',  1);
      insert into public.workout_exercises (id, workout_id, exercise_id, position) values
        (v_wea1, v_wa, v_ex1,  1),
        (v_wea2, v_wa, v_exg,  2),
        (v_web,  v_wb, v_ex2,  1),
        (v_wed,  v_wd, v_exg2, 1);

      insert into public.workout_sessions (id, student_id, workout_id, plan_id, workout_name_snapshot) values
        (v_sess_a, v_sa, v_wa, v_plan_a, 'Treino A'),
        (v_sess_b, v_sb, v_wb, v_plan_b, 'Treino B');
      insert into public.set_logs (session_id, workout_exercise_id, exercise_id, exercise_name_snapshot, set_number, reps_done, load_kg) values
        (v_sess_a, v_wea1, v_ex1, 'ZZ Ex P1 usado',            1, 10, 20),
        (v_sess_b, v_web,  v_ex2, 'ZZ Ex P1 nao usado por A',  1, 10, 30);

      v_step := 'fixtures: avaliacoes, fotos e check-ins';
      insert into public.assessment_metrics (id, owner_id, key, label) values
        (v_m_g,  null, 'zz_metric_global', 'Metrica global de teste'),
        (v_m_p1, v_p1, 'zz_metric_p1',     'Metrica do Personal 1'),
        (v_m_p2, v_p2, 'zz_metric_p2',     'Metrica do Personal 2');
      insert into public.assessments (id, student_id, personal_id) values
        (v_asm_a, v_sa, v_p1), (v_asm_b, v_sb, v_p1);
      insert into public.assessment_values (assessment_id, metric_id, value_numeric) values
        (v_asm_a, v_m_g, 80), (v_asm_b, v_m_g, 90);

      insert into public.progress_photo_sets (id, student_id, created_by) values
        (v_set_a, v_sa, v_ua), (v_set_b, v_sb, v_ub);
      insert into public.progress_photos (set_id, student_id, angle, storage_path) values
        (v_set_a, v_sa, 'frente', v_sa::text || '/' || v_set_a::text || '/frente.webp'),
        (v_set_b, v_sb, 'frente', v_sb::text || '/' || v_set_b::text || '/frente.webp');

      insert into public.weekly_checkins (id, student_id, week_start, energy) values
        (v_ck_a, v_sa, v_week, 3), (v_ck_b, v_sb, v_week, 3);

      -- =================================================================
      -- A. FLUXO DE CONVITE E ATIVAÇÃO
      -- =================================================================
      v_step := 'A. convite e ativacao';
      select status::text into v_tmp from public.students where id = v_sa;
      v_res := v_res || pg_temp.r(v_tmp = 'ativo',
        'Aluno vira "ativo" automaticamente ao aceitar os consentimentos obrigatórios', 'status=' || coalesce(v_tmp, 'null'));

      select status::text into v_tmp from public.students where id = v_sd;
      v_res := v_res || pg_temp.r(v_tmp = 'convidado',
        'Aluno sem consentimentos continua "convidado"', 'status=' || coalesce(v_tmp, 'null'));

      select count(*) > 0 into v_ok from public.student_invites where student_id = v_sa and accepted_at is not null;
      v_res := v_res || pg_temp.r(v_ok, 'Convite é marcado como aceito ao criar a conta do aluno');

      select count(*) = 0 into v_ok from public.profiles where id = v_ux;
      v_res := v_res || pg_temp.r(v_ok,
        'Usuário que se declara "personal" no user_metadata NÃO ganha perfil (papel só vem do servidor)');

      v_ok := false;
      begin
        insert into auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, email_confirmed_at, created_at, updated_at)
        values (gen_random_uuid(), 'authenticated', 'authenticated', 'outro@teste.invalid',
                jsonb_build_object('role', 'aluno', 'student_id', v_sc), '{}'::jsonb, now(), now(), now());
      exception when others then
        v_ok := true; v_tmp := sqlerrm;
      end;
      v_res := v_res || pg_temp.r(v_ok, 'Convite com e-mail diferente do cadastrado é BLOQUEADO', v_tmp);

      v_ok := false;
      begin
        insert into auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, email_confirmed_at, created_at, updated_at)
        values (gen_random_uuid(), 'authenticated', 'authenticated', 'a2@teste.invalid',
                jsonb_build_object('role', 'aluno', 'student_id', v_sa), '{}'::jsonb, now(), now(), now());
      exception when others then
        v_ok := true; v_tmp := sqlerrm;
      end;
      v_res := v_res || pg_temp.r(v_ok, 'Aluno já vinculado não pode ser vinculado de novo (convite usado)', v_tmp);

      -- =================================================================
      -- B. ISOLAMENTO ENTRE ALUNOS (leitura)
      -- =================================================================
      v_step := 'B. isolamento entre alunos';
      select * into v_r from pg_temp.exec_as(v_ua, 'select count(*) from public.students');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Aluno A enxerga só o próprio cadastro', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ua, format('select count(*) from public.students where id = %L', v_sb));
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Aluno A NÃO enxerga o Aluno B', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ua, 'select count(*) from public.workout_plans');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1,
        'Aluno A vê só o próprio plano ATIVO (não vê rascunho, modelo nem plano de outro)', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ua, 'select count(*) from public.workout_sessions');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Aluno A vê só as próprias sessões de treino', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ua, 'select count(*) from public.set_logs');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Aluno A vê só as próprias séries registradas', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ua, 'select count(*) from public.assessments');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Aluno A vê só as próprias avaliações', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ua, 'select count(*) from public.assessment_values');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Aluno A vê só os próprios valores de avaliação', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ua, 'select count(*) from public.v_student_metric_series');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'View de gráficos respeita a RLS (aluno A vê só a própria série)', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ua, 'select count(*) from public.progress_photos');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Aluno A vê só as próprias fotos', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ua, 'select count(*) from public.weekly_checkins');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Aluno A vê só os próprios check-ins', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ua, 'select count(*) from public.student_private_notes');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Aluno NÃO vê notas privadas do Personal', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ua, 'select count(*) from public.student_invites');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Aluno NÃO vê convites', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ua, 'select count(*) from public.exercises');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 2,
        'Aluno A vê só os exercícios do treino dele (2), não os de rascunho nem de outros', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ua, $q$select count(*) from public.assessment_metrics where key = 'zz_metric_p2'$q$);
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Aluno NÃO vê métrica personalizada de OUTRO Personal', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ua, $q$select count(*) from public.assessment_metrics where key in ('zz_metric_p1', 'zz_metric_global')$q$);
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 2, 'Aluno vê as métricas globais e as do SEU Personal', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ua, 'select count(*) from public.conversations');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Aluno A vê só a própria conversa', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ua, 'select count(*) from public.profiles');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 2, 'Aluno A vê só o próprio perfil e o do seu Personal', coalesce(v_r.err, 'visto=' || v_r.n));

      -- =================================================================
      -- C. ISOLAMENTO ENTRE PERSONAIS
      -- =================================================================
      v_step := 'C. isolamento entre personais';
      select * into v_r from pg_temp.exec_as(v_p1, 'select count(*) from public.students');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 3, 'Personal 1 enxerga só os 3 alunos dele (A, B, D)', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_p1, format('select count(*) from public.students where id = %L', v_sc));
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Personal 1 NÃO enxerga o aluno do Personal 2', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_p2, 'select count(*) from public.students');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Personal 2 enxerga só o aluno dele', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_p1, 'select count(*) from public.workout_plans');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 4, 'Personal 1 vê os 4 treinos/modelos dele e nenhum do Personal 2', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_p1, 'select count(*) from public.workout_sessions');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 2, 'Personal 1 vê as sessões dos alunos dele', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_p2, 'select count(*) from public.workout_sessions');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Personal 2 NÃO vê sessões de alunos do Personal 1', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_p2, 'select count(*) from public.assessments');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Personal 2 NÃO vê avaliações de alunos do Personal 1', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_p2, 'select count(*) from public.student_private_notes');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Personal 2 NÃO vê notas privadas do Personal 1', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_p1, 'select count(*) from public.student_private_notes');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Personal 1 vê as próprias notas privadas', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_p1,
        format('select count(*) from public.exercises where id in (%L, %L, %L, %L, %L)', v_ex1, v_ex2, v_ex3, v_exg, v_exg2));
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 4,
        'Personal 1 vê exercícios globais + próprios (4) e NÃO o exercício do Personal 2', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_p1, 'select count(*) from public.conversations');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 3, 'Personal 1 vê só as conversas dos alunos dele', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_p1, 'select count(*) from public.profiles');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 4, 'Personal 1 vê o próprio perfil e o dos 3 alunos dele (não o do aluno C)', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_p1, 'select count(*) from public.v_student_metric_series');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 2, 'View de gráficos: Personal 1 vê a série dos alunos dele', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_p2, 'select count(*) from public.v_student_metric_series');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'View de gráficos: Personal 2 não vê série de alunos alheios', coalesce(v_r.err, 'visto=' || v_r.n));

      -- =================================================================
      -- D. ESCRITAS PROIBIDAS
      -- =================================================================
      v_step := 'D. escritas proibidas';
      select * into v_r from pg_temp.exec_as(v_p1, format($q$
        with x as (insert into public.workout_plans (personal_id, student_id, name) values (%L, %L, 'Invasao') returning 1)
        select count(*) from x $q$, v_p1, v_sc));
      v_res := v_res || pg_temp.r(v_r.err is not null, 'Personal 1 NÃO cria treino para aluno do Personal 2', v_r.err);

      select * into v_r from pg_temp.exec_as(v_p1, format($q$
        with x as (insert into public.assessments (student_id, personal_id) values (%L, %L) returning 1)
        select count(*) from x $q$, v_sc, v_p1));
      v_res := v_res || pg_temp.r(v_r.err is not null, 'Personal 1 NÃO cria avaliação para aluno do Personal 2', v_r.err);

      select * into v_r from pg_temp.exec_as(v_p2, format($q$
        with x as (update public.students set full_name = 'Invadido' where id = %L returning 1)
        select count(*) from x $q$, v_sa));
      v_res := v_res || pg_temp.r(v_r.err is not null or v_r.n = 0, 'Personal 2 NÃO altera aluno do Personal 1', coalesce(v_r.err, 'linhas alteradas=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_p1, format($q$
        with x as (update public.students set personal_id = %L where id = %L returning 1)
        select count(*) from x $q$, v_p2, v_sa));
      v_res := v_res || pg_temp.r(v_r.err is not null, 'Personal 1 NÃO transfere aluno para outro Personal', v_r.err);

      select * into v_r from pg_temp.exec_as(v_p2, format($q$
        with x as (delete from public.exercises where id = %L returning 1)
        select count(*) from x $q$, v_ex1));
      v_res := v_res || pg_temp.r(v_r.err is not null or v_r.n = 0, 'Personal 2 NÃO apaga exercício do Personal 1', coalesce(v_r.err, 'linhas apagadas=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_p1, format($q$
        with x as (update public.students set status = 'ativo' where id = %L returning 1)
        select count(*) from x $q$, v_sd));
      v_res := v_res || pg_temp.r(v_r.err is not null, 'Personal NÃO pula os consentimentos ativando o aluno manualmente', v_r.err);

      select * into v_r from pg_temp.exec_as(v_ua, format($q$
        with x as (update public.students set status = 'pausado' where id = %L returning 1)
        select count(*) from x $q$, v_sa));
      v_res := v_res || pg_temp.r(v_r.err is not null, 'Aluno NÃO altera o próprio status', v_r.err);

      select * into v_r from pg_temp.exec_as(v_ua, format($q$
        with x as (update public.students set personal_id = %L where id = %L returning 1)
        select count(*) from x $q$, v_p2, v_sa));
      v_res := v_res || pg_temp.r(v_r.err is not null, 'Aluno NÃO troca o próprio Personal', v_r.err);

      select * into v_r from pg_temp.exec_as(v_ua, format($q$
        with x as (update public.students set goal = 'Ganhar massa' where id = %L returning 1)
        select count(*) from x $q$, v_sa));
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Aluno PODE editar o próprio objetivo (campo permitido)', coalesce(v_r.err, 'linhas=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ua, format($q$
        with x as (update public.profiles set role = 'personal' where id = %L returning 1)
        select count(*) from x $q$, v_ua));
      v_res := v_res || pg_temp.r(v_r.err is not null, 'Aluno NÃO consegue se promover a Personal (profiles.role)', v_r.err);

      select * into v_r from pg_temp.exec_as(v_ua, format($q$
        with x as (update public.profiles set full_name = 'Aluno A Renomeado' where id = %L returning 1)
        select count(*) from x $q$, v_ua));
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Aluno PODE editar o próprio nome', coalesce(v_r.err, 'linhas=' || v_r.n));

      select full_name into v_tmp from public.students where id = v_sa;
      v_res := v_res || pg_temp.r(v_tmp = 'Aluno A Renomeado', 'Nome do perfil é sincronizado com o cadastro do aluno', v_tmp);

      select * into v_r from pg_temp.exec_as(v_ua, format($q$
        with x as (insert into public.students (personal_id, full_name, email) values (%L, 'Falso', 'falso@teste.invalid') returning 1)
        select count(*) from x $q$, v_p1));
      v_res := v_res || pg_temp.r(v_r.err is not null, 'Aluno NÃO cadastra outros alunos', v_r.err);

      select * into v_r from pg_temp.exec_as(v_ua, format($q$
        with x as (insert into public.set_logs (session_id, exercise_name_snapshot, set_number) values (%L, 'x', 1) returning 1)
        select count(*) from x $q$, v_sess_b));
      v_res := v_res || pg_temp.r(v_r.err is not null, 'Aluno NÃO registra série na sessão de OUTRO aluno', v_r.err);

      select * into v_r from pg_temp.exec_as(v_ua, format($q$
        with x as (insert into public.workout_sessions (student_id, workout_name_snapshot) values (%L, 'x') returning 1)
        select count(*) from x $q$, v_sb));
      v_res := v_res || pg_temp.r(v_r.err is not null, 'Aluno NÃO cria sessão em nome de OUTRO aluno', v_r.err);

      select * into v_r from pg_temp.exec_as(v_ua, format($q$
        with x as (insert into public.workout_sessions (student_id, workout_id, workout_name_snapshot) values (%L, %L, 'x') returning 1)
        select count(*) from x $q$, v_sa, v_wb));
      v_res := v_res || pg_temp.r(v_r.err is not null, 'Aluno NÃO inicia treino que pertence a OUTRO aluno', v_r.err);

      select * into v_r from pg_temp.exec_as(v_ua, format($q$
        with x as (insert into public.workout_sessions (student_id, workout_id, plan_id, workout_name_snapshot) values (%L, %L, %L, 'Treino A') returning 1)
        select count(*) from x $q$, v_sa, v_wa, v_plan_a));
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Aluno PODE iniciar o próprio treino', coalesce(v_r.err, 'linhas=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ua, format($q$
        with x as (insert into public.set_logs (session_id, workout_exercise_id, exercise_id, exercise_name_snapshot, set_number, reps_done, load_kg)
                  values (%L, %L, %L, 'ZZ Ex Global usado por A', 1, 8, 10) returning 1)
        select count(*) from x $q$, v_sess_a, v_wea2, v_exg));
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Aluno PODE registrar série na própria sessão', coalesce(v_r.err, 'linhas=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ua, format($q$
        with x as (insert into public.assessments (student_id, personal_id) values (%L, %L) returning 1)
        select count(*) from x $q$, v_sa, v_p1));
      v_res := v_res || pg_temp.r(v_r.err is not null, 'Aluno NÃO cria avaliações', v_r.err);

      select * into v_r from pg_temp.exec_as(v_ua, format($q$
        with x as (insert into public.exercises (owner_id, name) values (%L, 'Exercicio do aluno') returning 1)
        select count(*) from x $q$, v_ua));
      v_res := v_res || pg_temp.r(v_r.err is not null, 'Aluno NÃO cadastra exercícios', v_r.err);

      select * into v_r from pg_temp.exec_as(v_ua, format($q$
        with x as (insert into public.notifications (user_id, type, title) values (%L, 'sistema', 'falsa') returning 1)
        select count(*) from x $q$, v_ua));
      v_res := v_res || pg_temp.r(v_r.err is not null, 'Usuário NÃO cria notificações (só triggers/servidor)', v_r.err);

      select * into v_r from pg_temp.exec_as(v_ua, $q$
        with x as (insert into public.audit_logs (action) values ('forjado') returning 1)
        select count(*) from x $q$);
      v_res := v_res || pg_temp.r(v_r.err is not null, 'Usuário NÃO escreve direto em audit_logs', v_r.err);

      select * into v_r from pg_temp.exec_as(v_ua, format($q$
        with x as (insert into public.conversations (personal_id, student_id) values (%L, %L) returning 1)
        select count(*) from x $q$, v_p1, v_sa));
      v_res := v_res || pg_temp.r(v_r.err is not null, 'Usuário NÃO cria conversas diretamente', v_r.err);

      -- =================================================================
      -- E. CONSENTIMENTOS (LGPD)
      -- =================================================================
      v_step := 'E. consentimentos';
      select * into v_r from pg_temp.exec_as(v_ua, format($q$
        with x as (insert into public.consents (user_id, student_id, type, version) values (%L, %L, 'termos_uso', '9.9') returning 1)
        select count(*) from x $q$, v_ua, v_sb));
      v_res := v_res || pg_temp.r(v_r.err is not null, 'Aluno NÃO registra consentimento em nome de OUTRO aluno (student_id)', v_r.err);

      select * into v_r from pg_temp.exec_as(v_ua, format($q$
        with x as (insert into public.consents (user_id, student_id, type, version) values (%L, %L, 'termos_uso', '9.9') returning 1)
        select count(*) from x $q$, v_ub, v_sa));
      v_res := v_res || pg_temp.r(v_r.err is not null, 'Aluno NÃO registra consentimento em nome de OUTRO usuário (user_id)', v_r.err);

      select * into v_r from pg_temp.exec_as(v_ua, format($q$
        with x as (insert into public.consents (user_id, student_id, type, version) values (%L, %L, 'uso_imagem_marketing', '1.0') returning 1)
        select count(*) from x $q$, v_ua, v_sa));
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Aluno PODE registrar o próprio consentimento', coalesce(v_r.err, 'linhas=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ua, format($q$
        with x as (update public.consents set revoked_at = now() where user_id = %L and type = 'uso_imagem_marketing' returning 1)
        select count(*) from x $q$, v_ua));
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Aluno PODE revogar o próprio consentimento', coalesce(v_r.err, 'linhas=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ua, format($q$
        with x as (update public.consents set revoked_at = null where user_id = %L and type = 'uso_imagem_marketing' returning 1)
        select count(*) from x $q$, v_ua));
      select revoked_at is not null into v_ok from public.consents where user_id = v_ua and type = 'uso_imagem_marketing';
      v_res := v_res || pg_temp.r(v_ok, 'Consentimento revogado NÃO pode ser "reativado" (precisa novo aceite)', coalesce(v_r.err, 'ok'));

      -- =================================================================
      -- F. ALUNO "CONVIDADO" (ainda não aceitou os consentimentos)
      -- =================================================================
      v_step := 'F. aluno convidado';
      select * into v_r from pg_temp.exec_as(v_ud, 'select count(*) from public.students');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Aluno convidado enxerga o próprio cadastro (para aceitar os termos)', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ud, format($q$
        with x as (insert into public.workout_sessions (student_id, workout_name_snapshot) values (%L, 'x') returning 1)
        select count(*) from x $q$, v_sd));
      v_res := v_res || pg_temp.r(v_r.err is not null, 'Aluno convidado NÃO usa treinos antes de aceitar os consentimentos', v_r.err);

      select * into v_r from pg_temp.exec_as(v_ud, format($q$
        with x as (insert into public.messages (conversation_id, sender_id, body) values (%L, %L, 'oi') returning 1)
        select count(*) from x $q$, v_conv_d, v_ud));
      v_res := v_res || pg_temp.r(v_r.err is not null, 'Aluno convidado NÃO envia mensagens antes de ativar', v_r.err);

      select * into v_r from pg_temp.exec_as(v_ud, format($q$
        with x as (insert into public.consents (user_id, student_id, type, version) values (%L, %L, 'termos_uso', '1.0') returning 1)
        select count(*) from x $q$, v_ud, v_sd));
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Aluno convidado PODE aceitar os termos', coalesce(v_r.err, 'linhas=' || v_r.n));

      -- =================================================================
      -- G. CHAT E NOTIFICAÇÕES
      -- =================================================================
      v_step := 'G. chat e notificacoes';
      select * into v_r from pg_temp.exec_as(v_ua, format($q$
        with x as (insert into public.messages (conversation_id, sender_id, body) values (%L, %L, 'Ola Personal') returning 1)
        select count(*) from x $q$, v_conv_a, v_ua));
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Aluno A PODE enviar mensagem na própria conversa', coalesce(v_r.err, 'linhas=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ua, format($q$
        with x as (insert into public.messages (conversation_id, sender_id, body) values (%L, %L, 'Invasao') returning 1)
        select count(*) from x $q$, v_conv_b, v_ua));
      v_res := v_res || pg_temp.r(v_r.err is not null, 'Aluno A NÃO envia mensagem na conversa de OUTRO aluno', v_r.err);

      select * into v_r from pg_temp.exec_as(v_ua, format($q$
        with x as (insert into public.messages (conversation_id, sender_id, body) values (%L, %L, 'Fingindo ser o Personal') returning 1)
        select count(*) from x $q$, v_conv_a, v_p1));
      v_res := v_res || pg_temp.r(v_r.err is not null, 'Ninguém envia mensagem se passando por OUTRO remetente', v_r.err);

      select * into v_r from pg_temp.exec_as(v_ua, format($q$
        with x as (insert into public.messages (conversation_id, sender_id, type, body) values (%L, %L, 'sistema', 'msg falsa do sistema') returning 1)
        select count(*) from x $q$, v_conv_a, v_ua));
      v_res := v_res || pg_temp.r(v_r.err is not null, 'Usuário NÃO cria mensagens do tipo "sistema"', v_r.err);

      select * into v_r from pg_temp.exec_as(v_p1, format('select count(*) from public.messages where conversation_id = %L', v_conv_a));
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Personal 1 lê a mensagem do aluno A', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ub, 'select count(*) from public.messages');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Aluno B NÃO lê a conversa do aluno A', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_p2, 'select count(*) from public.messages');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Personal 2 NÃO lê conversas do Personal 1', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_p1, $q$select count(*) from public.notifications where type = 'nova_mensagem' and read_at is null$q$);
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Personal 1 recebeu notificação de nova mensagem (trigger)', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ua, format('select count(*) from public.notifications where user_id = %L', v_p1));
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Aluno NÃO lê notificações do Personal', coalesce(v_r.err, 'visto=' || v_r.n));

      select id into v_msg_a from public.messages where conversation_id = v_conv_a limit 1;

      select * into v_r from pg_temp.exec_as(v_p1, format($q$
        with x as (update public.messages set deleted_at = now() where id = %L returning 1)
        select count(*) from x $q$, v_msg_a));
      v_res := v_res || pg_temp.r(v_r.err is not null or v_r.n = 0, 'Personal NÃO apaga mensagem escrita pelo aluno', coalesce(v_r.err, 'linhas=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_p1, format($q$
        with x as (update public.messages set body = 'editada' where id = %L returning 1)
        select count(*) from x $q$, v_msg_a));
      v_res := v_res || pg_temp.r(v_r.err is not null, 'Ninguém edita o texto de mensagens (só excluir)', v_r.err);

      select * into v_r from pg_temp.exec_as(v_ua, format($q$
        with x as (update public.messages set deleted_at = now() where id = %L returning 1)
        select count(*) from x $q$, v_msg_a));
      select (body is null and deleted_at is not null) into v_ok from public.messages where id = v_msg_a;
      v_res := v_res || pg_temp.r(v_r.err is null and v_ok, 'Autor PODE excluir a própria mensagem (conteúdo é apagado)', coalesce(v_r.err, 'ok'));

      -- status "Lida" (migração 20260926000001): participantes veem a leitura um do outro
      insert into public.conversation_reads (conversation_id, user_id, last_read_at)
      values (v_conv_a, v_p1, now()) on conflict (conversation_id, user_id) do nothing;
      select * into v_r from pg_temp.exec_as(v_ua, format(
        'select count(*) from public.conversation_reads where conversation_id = %L and user_id = %L', v_conv_a, v_p1));
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Aluno VÊ até onde o Personal leu a conversa dele (status Lida)', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ub, format(
        'select count(*) from public.conversation_reads where conversation_id = %L', v_conv_a));
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Aluno B NÃO vê leituras da conversa do aluno A', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ua, format($q$
        with x as (update public.conversation_reads set last_read_at = now() where conversation_id = %L and user_id = %L returning 1)
        select count(*) from x $q$, v_conv_a, v_p1));
      v_res := v_res || pg_temp.r(v_r.err is not null or v_r.n = 0, 'Aluno NÃO altera a leitura do Personal', coalesce(v_r.err, 'linhas=' || v_r.n));

      -- =================================================================
      -- H. CHECK-IN SEMANAL
      -- =================================================================
      v_step := 'H. check-in';
      select * into v_r from pg_temp.exec_as(v_ua, format($q$
        with x as (update public.weekly_checkins set energy = 4 where id = %L returning 1)
        select count(*) from x $q$, v_ck_a));
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Aluno PODE editar o próprio check-in (antes da resposta)', coalesce(v_r.err, 'linhas=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ua, format($q$
        with x as (update public.weekly_checkins set energy = 1 where id = %L returning 1)
        select count(*) from x $q$, v_ck_b));
      v_res := v_res || pg_temp.r(v_r.err is not null or v_r.n = 0, 'Aluno A NÃO edita check-in do aluno B', coalesce(v_r.err, 'linhas=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ua, format($q$
        with x as (update public.weekly_checkins set personal_reply = 'eu mesmo respondi' where id = %L returning 1)
        select count(*) from x $q$, v_ck_a));
      v_res := v_res || pg_temp.r(v_r.err is not null, 'Aluno NÃO escreve a resposta do Personal', v_r.err);

      select * into v_r from pg_temp.exec_as(v_p1, format($q$
        with x as (update public.weekly_checkins set personal_reply = 'Bom trabalho!' where id = %L returning 1)
        select count(*) from x $q$, v_ck_a));
      select replied_at is not null into v_ok from public.weekly_checkins where id = v_ck_a;
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1 and v_ok, 'Personal PODE responder o check-in (data da resposta é automática)', coalesce(v_r.err, 'linhas=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_p1, format($q$
        with x as (update public.weekly_checkins set energy = 1 where id = %L returning 1)
        select count(*) from x $q$, v_ck_a));
      v_res := v_res || pg_temp.r(v_r.err is not null, 'Personal NÃO altera as respostas do aluno no check-in', v_r.err);

      select * into v_r from pg_temp.exec_as(v_ua, format($q$
        with x as (update public.weekly_checkins set energy = 2 where id = %L returning 1)
        select count(*) from x $q$, v_ck_a));
      v_res := v_res || pg_temp.r(v_r.err is not null, 'Aluno NÃO edita check-in depois de respondido', v_r.err);

      select * into v_r from pg_temp.exec_as(v_ua, format('select count(*) from public.notifications where type = %L', 'checkin_respondido'));
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Aluno recebeu notificação da resposta do check-in (trigger)', coalesce(v_r.err, 'visto=' || v_r.n));

      -- perguntas novas do feedback semanal (migração 20260923000001)
      select * into v_r from pg_temp.exec_as(v_ub, format($q$
        with x as (update public.weekly_checkins set training_feeling = 4, progress_feeling = 3, difficulties = 'teste' where id = %L returning 1)
        select count(*) from x $q$, v_ck_b));
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Aluno PODE responder as perguntas novas do feedback', coalesce(v_r.err, 'linhas=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_p1, format($q$
        with x as (update public.weekly_checkins set training_feeling = 1 where id = %L returning 1)
        select count(*) from x $q$, v_ck_b));
      v_res := v_res || pg_temp.r(v_r.err is not null, 'Personal NÃO altera "como se sentiu nos treinos" do aluno', v_r.err);

      select * into v_r from pg_temp.exec_as(v_p1, format($q$
        with x as (update public.weekly_checkins set difficulties = 'mudado' where id = %L returning 1)
        select count(*) from x $q$, v_ck_b));
      v_res := v_res || pg_temp.r(v_r.err is not null, 'Personal NÃO altera as dificuldades relatadas pelo aluno', v_r.err);

      -- configuração da análise de volume (migração 20260925000001)
      insert into public.personal_profiles (profile_id) values (v_p1) on conflict (profile_id) do nothing;
      select * into v_r from pg_temp.exec_as(v_p1, format($q$
        with x as (update public.personal_profiles set secondary_muscle_weight = 1 where profile_id = %L returning 1)
        select count(*) from x $q$, v_p1));
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Personal PODE configurar como os grupos secundários contam', coalesce(v_r.err, 'linhas=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ua, format($q$
        with x as (update public.personal_profiles set secondary_muscle_weight = 0 where profile_id = %L returning 1)
        select count(*) from x $q$, v_p1));
      v_res := v_res || pg_temp.r(v_r.err is not null or v_r.n = 0, 'Aluno NÃO altera a configuração de volume do Personal', coalesce(v_r.err, 'linhas=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_p1, format($q$
        with x as (update public.personal_profiles set secondary_muscle_weight = 2 where profile_id = %L returning 1)
        select count(*) from x $q$, v_p1));
      v_res := v_res || pg_temp.r(v_r.err is not null, 'Peso de grupo secundário fora de 0 a 1 é recusado', v_r.err);

      -- calorias estimadas por exercício (migração 20260925000002)
      select * into v_r from pg_temp.exec_as(v_p1, format($q$
        with x as (update public.exercises set kcal_per_min = 7.5 where id = %L returning 1)
        select count(*) from x $q$, v_ex1));
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Personal PODE informar kcal/min do próprio exercício', coalesce(v_r.err, 'linhas=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_p1, format($q$
        with x as (update public.exercises set kcal_per_min = 7.5 where id = %L returning 1)
        select count(*) from x $q$, v_ex3));
      v_res := v_res || pg_temp.r(v_r.err is not null or v_r.n = 0, 'Personal 1 NÃO altera kcal/min de exercício do Personal 2', coalesce(v_r.err, 'linhas=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_p1, format($q$
        with x as (update public.exercises set kcal_per_min = 50 where id = %L returning 1)
        select count(*) from x $q$, v_ex1));
      v_res := v_res || pg_temp.r(v_r.err is not null, 'kcal/min fora de 0 a 30 é recusado', v_r.err);

      -- dias de treino combinados (students.training_days)
      select * into v_r from pg_temp.exec_as(v_p1, format($q$
        with x as (update public.students set training_days = '{1,3,5}' where id = %L returning 1)
        select count(*) from x $q$, v_sa));
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Personal PODE definir os dias de treino do aluno', coalesce(v_r.err, 'linhas=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ua, format($q$
        with x as (update public.students set training_days = '{1,2,3,4,5,6,7}' where id = %L returning 1)
        select count(*) from x $q$, v_sa));
      v_res := v_res || pg_temp.r(v_r.err is not null, 'Aluno NÃO altera os próprios dias de treino', v_r.err);

      select * into v_r from pg_temp.exec_as(v_p1, format($q$
        with x as (update public.students set training_days = '{0,8}' where id = %L returning 1)
        select count(*) from x $q$, v_sa));
      v_res := v_res || pg_temp.r(v_r.err is not null, 'Dia de treino inválido é recusado (só 1 a 7)', v_r.err);

      -- =================================================================
      -- I. FOTOS (exigem consentimento) e STORAGE
      -- =================================================================
      v_step := 'I. fotos';
      select * into v_r from pg_temp.exec_as(v_p1, 'select count(*) from public.progress_photos');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1,
        'Personal 1 vê só as fotos do aluno que autorizou (A); não vê as do B (sem consentimento)', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_p2, 'select count(*) from public.progress_photos');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Personal 2 NÃO vê fotos de alunos do Personal 1', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ub, 'select count(*) from public.progress_photos');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Aluno B vê só a própria foto (não a do A)', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ua, format($q$
        with x as (insert into public.progress_photo_sets (student_id, created_by) values (%L, %L) returning 1)
        select count(*) from x $q$, v_sa, v_ua));
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Aluno A (com consentimento) PODE criar conjunto de fotos', coalesce(v_r.err, 'linhas=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ub, format($q$
        with x as (insert into public.progress_photo_sets (student_id, created_by) values (%L, %L) returning 1)
        select count(*) from x $q$, v_sb, v_ub));
      v_res := v_res || pg_temp.r(v_r.err is not null, 'Aluno B (SEM consentimento de fotos) NÃO cria conjunto de fotos', v_r.err);

      select * into v_r from pg_temp.exec_as(v_ua, format($q$
        with x as (insert into public.progress_photo_sets (student_id, created_by) values (%L, %L) returning 1)
        select count(*) from x $q$, v_sb, v_ua));
      v_res := v_res || pg_temp.r(v_r.err is not null, 'Aluno A NÃO cria fotos na conta do aluno B', v_r.err);

      -- ---- Storage (só roda se o 04_storage.sql foi executado) ----------
      v_step := 'I. storage';
      if exists (select 1 from storage.buckets where id = 'progress-photos')
        and exists (select 1 from pg_policies where schemaname = 'storage' and policyname = 'app_photos_insert')
        and exists (select 1 from pg_policies where schemaname = 'storage' and policyname = 'app_chat_insert') then

        select * into v_r from pg_temp.exec_as(v_ua, format($q$
          with x as (insert into storage.objects (bucket_id, name) values ('progress-photos', %L) returning 1)
          select count(*) from x $q$, v_sa::text || '/' || v_set_a::text || '/lado-1.webp'));
        v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Storage: aluno A PODE enviar foto para a própria pasta', coalesce(v_r.err, 'linhas=' || v_r.n));

        select * into v_r from pg_temp.exec_as(v_ua, format($q$
          with x as (insert into storage.objects (bucket_id, name) values ('progress-photos', %L) returning 1)
          select count(*) from x $q$, v_sb::text || '/' || v_set_b::text || '/invasao.webp'));
        v_res := v_res || pg_temp.r(v_r.err is not null, 'Storage: aluno A NÃO envia arquivo para a pasta do aluno B', v_r.err);

        select * into v_r from pg_temp.exec_as(v_ub, format($q$
          with x as (insert into storage.objects (bucket_id, name) values ('progress-photos', %L) returning 1)
          select count(*) from x $q$, v_sb::text || '/' || v_set_b::text || '/sem-consent.webp'));
        v_res := v_res || pg_temp.r(v_r.err is not null, 'Storage: aluno B NÃO envia foto sem consentimento', v_r.err);

        select * into v_r from pg_temp.exec_as(v_p1, $q$select count(*) from storage.objects where bucket_id = 'progress-photos'$q$);
        v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Storage: Personal 1 lê a foto do aluno A (consentimento ativo)', coalesce(v_r.err, 'visto=' || v_r.n));

        select * into v_r from pg_temp.exec_as(v_ub, $q$select count(*) from storage.objects where bucket_id = 'progress-photos'$q$);
        v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Storage: aluno B NÃO lê a foto do aluno A', coalesce(v_r.err, 'visto=' || v_r.n));

        select * into v_r from pg_temp.exec_as(v_p2, $q$select count(*) from storage.objects where bucket_id = 'progress-photos'$q$);
        v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Storage: Personal 2 NÃO lê fotos de alunos do Personal 1', coalesce(v_r.err, 'visto=' || v_r.n));

        select * into v_r from pg_temp.exec_as(v_ua, $q$select count(*) from storage.objects where bucket_id = 'progress-photos'$q$);
        v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Storage: aluno A lê a própria foto', coalesce(v_r.err, 'visto=' || v_r.n));

        select * into v_r from pg_temp.exec_as(v_ua, format($q$
          with x as (insert into storage.objects (bucket_id, name) values ('chat-attachments', %L) returning 1)
          select count(*) from x $q$, v_conv_a::text || '/anexo.webp'));
        v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Storage: aluno A PODE anexar arquivo na própria conversa', coalesce(v_r.err, 'linhas=' || v_r.n));

        select * into v_r from pg_temp.exec_as(v_ua, format($q$
          with x as (insert into storage.objects (bucket_id, name) values ('chat-attachments', %L) returning 1)
          select count(*) from x $q$, v_conv_b::text || '/anexo.webp'));
        v_res := v_res || pg_temp.r(v_r.err is not null, 'Storage: aluno A NÃO anexa arquivo em conversa alheia', v_r.err);

        select * into v_r from pg_temp.exec_as(v_ub, $q$select count(*) from storage.objects where bucket_id = 'chat-attachments'$q$);
        v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Storage: aluno B NÃO lê anexos da conversa do aluno A', coalesce(v_r.err, 'visto=' || v_r.n));
      else
        v_res := v_res || pg_temp.r(true, 'Storage: testes PULADOS (rode o 04_storage.sql para testá-los)');
      end if;

      -- revogação do consentimento de fotos: o Personal perde o acesso, o aluno mantém
      v_step := 'I. revogacao de fotos';
      update public.consents set revoked_at = now()
      where student_id = v_sa and type = 'fotos_evolucao';

      select * into v_r from pg_temp.exec_as(v_p1, 'select count(*) from public.progress_photos');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0,
        'Após o aluno REVOGAR o consentimento, o Personal deixa de ver as fotos', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ua, 'select count(*) from public.progress_photos');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'O aluno continua vendo as próprias fotos', coalesce(v_r.err, 'visto=' || v_r.n));

      -- =================================================================
      -- J. TREINOS: regras de negócio
      -- =================================================================
      v_step := 'J. treinos';
      select * into v_r from pg_temp.exec_as(v_p1, format($q$
        with x as (update public.workout_plans set status = 'ativo' where id = %L returning 1)
        select count(*) from x $q$, v_draft_a));
      select status::text into v_tmp from public.workout_plans where id = v_plan_a;
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1 and v_tmp = 'encerrado',
        'Ativar um novo plano encerra automaticamente o plano anterior do aluno', coalesce(v_r.err, 'plano anterior=' || coalesce(v_tmp, 'null')));

      select * into v_r from pg_temp.exec_as(v_ua, $q$select count(*) from public.notifications where type = 'treino_atribuido'$q$);
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 2, 'Aluno recebeu notificações de treino (plano inicial + plano novo) via trigger', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_p1, format($q$
        with x as (delete from public.workout_plans where id = %L returning 1)
        select count(*) from x $q$, v_plan_b));
      v_res := v_res || pg_temp.r(v_r.err is not null or v_r.n = 0, 'Plano ATIVO não pode ser apagado (só arquivado)', coalesce(v_r.err, 'linhas apagadas=' || v_r.n));

      -- =================================================================
      -- K. AUDITORIA
      -- =================================================================
      v_step := 'K. auditoria';
      select * into v_r from pg_temp.exec_as(v_ua, format($q$select count(*) from (select public.log_audit('teste', 'students', null, %L)) t$q$, v_sa));
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Aluno PODE registrar auditoria sobre si mesmo (RPC log_audit)', coalesce(v_r.err, 'linhas=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ua, format($q$select count(*) from (select public.log_audit('teste', 'students', null, %L)) t$q$, v_sb));
      v_res := v_res || pg_temp.r(v_r.err is not null, 'Aluno NÃO registra auditoria sobre OUTRO aluno', v_r.err);

      select * into v_r from pg_temp.exec_as(v_p1, $q$select count(*) from public.audit_logs where action = 'teste'$q$);
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Personal 1 lê os logs de auditoria do tenant dele', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ua, 'select count(*) from public.audit_logs');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Aluno NÃO lê logs de auditoria', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_p2, 'select count(*) from public.audit_logs');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Personal 2 NÃO lê logs do Personal 1', coalesce(v_r.err, 'visto=' || v_r.n));

      v_ok := false;
      begin
        delete from public.audit_logs where action = 'teste';
      exception when others then
        v_ok := true; v_tmp := sqlerrm;
      end;
      v_res := v_res || pg_temp.r(v_ok, 'audit_logs é somente-inserção (nem o administrador apaga linhas)', v_tmp);

      -- =================================================================
      -- L. USUÁRIO SEM PERFIL E ANÔNIMO
      -- =================================================================
      v_step := 'L. sem perfil e anonimo';
      select * into v_r from pg_temp.exec_as(v_ux, 'select count(*) from public.students');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Usuário autenticado SEM perfil não vê alunos', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ux, 'select count(*) from public.exercises');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Usuário SEM perfil não vê exercícios', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ux, 'select count(*) from public.assessment_metrics');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Usuário SEM perfil não vê o catálogo de métricas', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ux, 'select count(*) from public.profiles');
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Usuário SEM perfil não vê nenhum perfil', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(null, 'select count(*) from public.students');
      v_res := v_res || pg_temp.r(v_r.err is not null, 'Visitante ANÔNIMO não acessa students', v_r.err);

      select * into v_r from pg_temp.exec_as(null, 'select count(*) from public.exercises');
      v_res := v_res || pg_temp.r(v_r.err is not null, 'Visitante ANÔNIMO não acessa exercises', v_r.err);

      select * into v_r from pg_temp.exec_as(null, 'select count(*) from public.messages');
      v_res := v_res || pg_temp.r(v_r.err is not null, 'Visitante ANÔNIMO não acessa messages', v_r.err);

      -- =================================================================
      -- M. INTERESSADOS ("Quero me tornar aluno") — migração 20260930000001
      -- =================================================================
      v_step := 'M. interessados';
      declare
        v_owner uuid;
        v_other uuid;
        v_lead  uuid;
        v_ins   text := 'insert into public.leads (full_name, whatsapp, goal, experience, days_per_week, modality, privacy_version) '
                     || 'values (''Teste Interessado'', ''5511900000001'', ''hipertrofia'', ''nunca'', 3, ''online'', ''teste'')';
      begin
        v_tmp := pg_temp.run_as(null, v_ins);
        v_res := v_res || pg_temp.r(v_tmp is null, 'Visitante ANÔNIMO consegue enviar "Quero me tornar aluno"', v_tmp);

        select l.id, l.personal_id into v_lead, v_owner
          from public.leads l where l.whatsapp = '5511900000001' order by l.created_at desc limit 1;
        v_res := v_res || pg_temp.r(
          v_owner = (select pp.profile_id from public.personal_profiles pp order by pp.created_at limit 1),
          'Interessado vai para o Personal do sistema (definido pelo banco, não pelo visitante)', coalesce(v_owner::text, 'sem linha'));
        v_other := case when v_owner = v_p2 then v_p1 else v_p2 end;

        v_res := v_res || pg_temp.r(
          exists (select 1 from public.notifications n where n.user_id = v_owner and n.type = 'novo_interessado'
                   and n.data ->> 'lead_id' = v_lead::text),
          'Novo interessado gera aviso no sino do Personal');

        v_tmp := pg_temp.run_as(null, v_ins);
        v_res := v_res || pg_temp.r(v_tmp like '%LEAD_REPETIDO%', 'Mesmo WhatsApp de novo em menos de 10 min é barrado', v_tmp);

        v_tmp := pg_temp.run_as(null,
          'insert into public.leads (full_name, whatsapp, goal, experience, days_per_week, modality, privacy_version, status) '
          || 'values (''Teste'', ''5511900000002'', ''saude'', ''nunca'', 2, ''online'', ''teste'', ''virou_aluno'')');
        v_res := v_res || pg_temp.r(v_tmp like '%permission denied%', 'Visitante não escolhe a situação do interessado', v_tmp);

        select * into v_r from pg_temp.exec_as(null, 'select count(*) from public.leads');
        v_res := v_res || pg_temp.r(v_r.err is not null, 'Visitante ANÔNIMO não lê interessados', v_r.err);

        select * into v_r from pg_temp.exec_as(v_ua, 'select count(*) from public.leads');
        v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Aluno não vê interessados', coalesce(v_r.err, 'visto=' || v_r.n));

        select * into v_r from pg_temp.exec_as(v_other, 'select count(*) from public.leads where whatsapp = ''5511900000001''');
        v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Outro Personal não vê o interessado', coalesce(v_r.err, 'visto=' || v_r.n));

        select * into v_r from pg_temp.exec_as(v_owner, format('select count(*) from public.leads where id = %L', v_lead));
        v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Personal vê o próprio interessado', coalesce(v_r.err, 'visto=' || v_r.n));

        select * into v_r from pg_temp.exec_as(v_owner,
          format('with u as (update public.leads set status = ''em_conversa'' where id = %L returning 1) select count(*) from u', v_lead));
        v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Personal muda a situação do interessado', coalesce(v_r.err, 'alterados=' || v_r.n));

        v_tmp := pg_temp.run_as(v_owner,
          format('update public.leads set whatsapp = ''5511988887777'' where id = %L', v_lead));
        v_res := v_res || pg_temp.r(v_tmp like '%permission denied%', 'Respostas do interessado não podem ser alteradas', v_tmp);

        select * into v_r from pg_temp.exec_as(v_other,
          format('with d as (delete from public.leads where id = %L returning 1) select count(*) from d', v_lead));
        v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Outro Personal não exclui o interessado', coalesce(v_r.err, 'excluidos=' || v_r.n));

        select * into v_r from pg_temp.exec_as(v_owner,
          format('with d as (delete from public.leads where id = %L returning 1) select count(*) from d', v_lead));
        v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Personal exclui o interessado (pedido de exclusão LGPD)', coalesce(v_r.err, 'excluidos=' || v_r.n));
      end;

      -- =================================================================
      -- N. AVISOS NO CELULAR (push) — migração 20261002000001
      -- =================================================================
      v_step := 'N. avisos push';
      declare
        v_ep    text := 'https://push.teste.invalid/aparelho-' || gen_random_uuid();
        v_claim text;
      begin
        v_claim := format('select public.claim_push_subscription(%L, %L, %L, %L)',
                          v_ep, repeat('k', 87), repeat('a', 22), 'teste');

        v_tmp := pg_temp.run_as(null, v_claim);
        v_res := v_res || pg_temp.r(v_tmp is not null, 'Visitante ANÔNIMO não inscreve aparelho para avisos', v_tmp);

        v_tmp := pg_temp.run_as(v_ua, v_claim);
        v_res := v_res || pg_temp.r(
          v_tmp is null and exists (select 1 from public.push_subscriptions s where s.endpoint = v_ep and s.user_id = v_ua),
          'Aluno inscreve o próprio aparelho para avisos', v_tmp);

        select * into v_r from pg_temp.exec_as(v_ub, format('select count(*) from public.push_subscriptions where endpoint = %L', v_ep));
        v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Outro aluno não vê o aparelho inscrito de alguém', coalesce(v_r.err, 'visto=' || v_r.n));

        select * into v_r from pg_temp.exec_as(v_p1, format('select count(*) from public.push_subscriptions where endpoint = %L', v_ep));
        v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Personal não vê os aparelhos dos alunos', coalesce(v_r.err, 'visto=' || v_r.n));

        select * into v_r from pg_temp.exec_as(v_ub,
          format('with d as (delete from public.push_subscriptions where endpoint = %L returning 1) select count(*) from d', v_ep));
        v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Outro aluno não apaga o aparelho inscrito de alguém', coalesce(v_r.err, 'apagados=' || v_r.n));

        -- celular compartilhado: quem entra depois e ativa os avisos passa a ser o dono do aparelho
        v_tmp := pg_temp.run_as(v_ub, v_claim);
        v_res := v_res || pg_temp.r(
          v_tmp is null
            and exists (select 1 from public.push_subscriptions s where s.endpoint = v_ep and s.user_id = v_ub)
            and not exists (select 1 from public.push_subscriptions s where s.endpoint = v_ep and s.user_id = v_ua),
          'Aparelho compartilhado: avisos passam para a conta logada (a anterior deixa de receber)', v_tmp);

        v_tmp := pg_temp.run_as(v_ua, format('select public.claim_push_subscription(%L, %L, %L)',
                                             'http://inseguro.invalid/x', repeat('k', 87), repeat('a', 22)));
        v_res := v_res || pg_temp.r(v_tmp like '%PUSH_INVALIDO%', 'Endereço de aviso sem https é recusado', v_tmp);

        -- o trigger de envio nunca pode impedir o aviso dentro do app
        begin
          perform private.notify(v_ub, 'sistema', 'Teste de aviso', null, '{}'::jsonb, null);
          v_ok := exists (select 1 from public.notifications n where n.user_id = v_ub and n.title = 'Teste de aviso');
          v_tmp := null;
        exception when others then
          v_ok := false; v_tmp := sqlerrm;
        end;
        v_res := v_res || pg_temp.r(v_ok, 'Aviso dentro do app continua sendo criado com aparelho inscrito', v_tmp);
      end;

      -- =================================================================
      -- O. FOTO E ÁUDIO NO CHAT — migração 20261003000001
      --    (só roda se o bucket chat-attachments e a regra de exclusão existirem)
      -- =================================================================
      v_step := 'O. chat foto e audio';
      if exists (select 1 from storage.buckets where id = 'chat-attachments')
        and exists (select 1 from pg_policies where schemaname = 'storage' and policyname = 'app_chat_delete') then
        declare
          v_img   text := v_conv_a::text || '/' || gen_random_uuid()::text || '.webp';
          v_aud   text := v_conv_a::text || '/' || gen_random_uuid()::text || '.webm';
          v_other text := v_conv_b::text || '/' || gen_random_uuid()::text || '.webp';
          v_ins   text := 'with x as (insert into public.messages (conversation_id, sender_id, type, body, attachment_path, media_duration_s) '
                       || 'values (%L, %L, %L, %L, %L, %s) returning 1) select count(*) from x';
        begin
          -- arquivos "já enviados" (como o Storage grava: com o dono)
          insert into storage.objects (bucket_id, name, owner_id) values
            ('chat-attachments', v_img, v_ua::text),
            ('chat-attachments', v_aud, v_ua::text),
            ('chat-attachments', v_other, v_ub::text);

          select * into v_r from pg_temp.exec_as(v_ua, format(v_ins, v_conv_a, v_ua, 'imagem', 'Minha legenda', v_img, 'null'));
          v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Chat: aluno A envia foto da própria conversa', coalesce(v_r.err, 'linhas=' || v_r.n));

          select * into v_r from pg_temp.exec_as(v_ua, format(v_ins, v_conv_a, v_ua, 'imagem', null, v_other, 'null'));
          v_res := v_res || pg_temp.r(v_r.err like '%ANEXO_INVALIDO%', 'Chat: mensagem NÃO aponta para arquivo de outra conversa', v_r.err);

          select * into v_r from pg_temp.exec_as(v_ua, format(v_ins, v_conv_a, v_ua, 'imagem', null,
            v_conv_a::text || '/' || gen_random_uuid()::text || '.webp', 'null'));
          v_res := v_res || pg_temp.r(v_r.err like '%ANEXO_INVALIDO%', 'Chat: mensagem NÃO aponta para arquivo que não foi enviado', v_r.err);

          select * into v_r from pg_temp.exec_as(v_ua, format(v_ins, v_conv_a, v_ua, 'audio', null, v_img, '20'));
          v_res := v_res || pg_temp.r(v_r.err like '%ANEXO_INVALIDO%', 'Chat: áudio com arquivo de foto é recusado', v_r.err);

          select * into v_r from pg_temp.exec_as(v_ua, format(v_ins, v_conv_a, v_ua, 'audio', null, v_aud, '9999'));
          v_res := v_res || pg_temp.r(v_r.err is not null, 'Chat: duração de áudio absurda é recusada', v_r.err);

          select * into v_r from pg_temp.exec_as(v_ua, format(v_ins, v_conv_a, v_ua, 'audio', null, v_aud, '30'));
          v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Chat: aluno A envia áudio de 30 s', coalesce(v_r.err, 'linhas=' || v_r.n));

          select * into v_r from pg_temp.exec_as(v_ua, format(v_ins, v_conv_a, v_ua, 'texto', 'oi', v_img, 'null'));
          v_res := v_res || pg_temp.r(v_r.err like '%ANEXO_INVALIDO%', 'Chat: mensagem de texto não leva arquivo', v_r.err);

          -- O Supabase bloqueia DELETE direto em storage.objects (só pela API de arquivos).
          -- Liberamos só nesta transação de teste para conferir a regra app_chat_delete de verdade.
          perform set_config('storage.allow_delete_query', 'true', true);
          v_tmp := format('with d as (delete from storage.objects where bucket_id = ''chat-attachments'' and name = %L returning 1) select count(*) from d', v_img);
          select * into v_r from pg_temp.exec_as(v_p1, v_tmp);

          if v_r.err like '%Direct deletion%' then
            -- A trava não pôde ser liberada nesta versão: confere a regra pela definição dela.
            v_ok := exists (
              select 1 from pg_policies pp
               where pp.schemaname = 'storage' and pp.tablename = 'objects' and pp.policyname = 'app_chat_delete'
                 and pp.cmd = 'DELETE'
                 and pp.qual like '%chat-attachments%' and pp.qual like '%owner_id%' and pp.qual like '%auth.uid()%'
            );
            v_res := v_res || pg_temp.r(v_ok,
              'Chat: só quem enviou apaga o arquivo (regra conferida pela definição; o Supabase não deixa testar a exclusão direto pelo SQL)');
          else
            v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Chat: o outro participante NÃO apaga arquivo enviado pelo aluno', coalesce(v_r.err, 'apagados=' || v_r.n));

            select * into v_r from pg_temp.exec_as(v_ub, v_tmp);
            v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Chat: aluno B NÃO apaga arquivo de outra conversa', coalesce(v_r.err, 'apagados=' || v_r.n));

            select * into v_r from pg_temp.exec_as(v_ua, v_tmp);
            v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Chat: quem enviou apaga o próprio arquivo', coalesce(v_r.err, 'apagados=' || v_r.n));
          end if;
        end;
      else
        v_res := v_res || pg_temp.r(true, 'Chat foto/áudio: testes PULADOS (rode o 04_storage.sql e a migração 20261003000001)');
      end if;

      -- =================================================================
      -- P. LEMBRETE DO FEEDBACK SEMANAL — migração 20261003000002
      -- =================================================================
      v_step := 'P. lembrete feedback';
      declare
        v_week date := (now() at time zone 'America/Sao_Paulo')::date
                       - (extract(isodow from now() at time zone 'America/Sao_Paulo')::int - 1);
        v_n    int;
      begin
        select * into v_r from pg_temp.exec_as(v_p1, format(
          'with u as (update public.personal_profiles set feedback_reminder_dow = 7, feedback_reminder_hour = 9 where profile_id = %L returning 1) select count(*) from u', v_p1));
        v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Lembrete: Personal muda o dia e a hora do próprio lembrete', coalesce(v_r.err, 'alterados=' || v_r.n));

        select * into v_r from pg_temp.exec_as(v_ua, format(
          'with u as (update public.personal_profiles set feedback_reminder_enabled = false where profile_id = %L returning 1) select count(*) from u', v_p1));
        v_res := v_res || pg_temp.r(v_r.err is not null or v_r.n = 0, 'Lembrete: aluno NÃO desliga o lembrete do Personal', coalesce(v_r.err, 'alterados=' || v_r.n));

        v_tmp := pg_temp.run_as(v_p1, format('update public.personal_profiles set feedback_reminder_hour = 25 where profile_id = %L', v_p1));
        v_res := v_res || pg_temp.r(v_tmp is not null, 'Lembrete: horário inválido (25h) é recusado', v_tmp);

        v_tmp := pg_temp.run_as(v_p1, 'select private.send_feedback_reminders(true)');
        v_res := v_res || pg_temp.r(v_tmp is not null, 'Lembrete: usuário do app NÃO dispara os lembretes', v_tmp);

        -- envio (forçado, ignorando dia/hora): aluno A sem Feedback nesta semana recebe 1 aviso
        delete from public.weekly_checkins where student_id = v_sa and week_start = v_week;
        update public.personal_profiles set feedback_reminder_enabled = true where profile_id = v_p1;
        perform private.send_feedback_reminders(true);
        perform private.send_feedback_reminders(true); -- de novo: não pode duplicar
        select count(*) into v_n from public.notifications n
         where n.user_id = v_ua and n.type = 'checkin_pendente' and n.data ->> 'week_start' = v_week::text;
        v_res := v_res || pg_temp.r(v_n = 1, 'Lembrete: aluno sem Feedback recebe 1 aviso por semana (sem duplicar)', 'avisos=' || v_n);

        select count(*) into v_n from public.notifications n
         join public.students s on s.user_id = n.user_id
         where s.id = v_sd and n.type = 'checkin_pendente' and n.data ->> 'week_start' = v_week::text;
        v_res := v_res || pg_temp.r(v_n = 0, 'Lembrete: aluno que ainda não ativou a conta não recebe', 'avisos=' || v_n);

        insert into public.weekly_checkins (student_id, week_start, energy) values (v_sa, v_week, 4);
        select count(*) into v_n from public.notifications n
         where n.user_id = v_ua and n.type = 'checkin_pendente' and n.data ->> 'week_start' = v_week::text and n.read_at is null;
        v_res := v_res || pg_temp.r(v_n = 0, 'Lembrete: ao mandar o Feedback, o aviso da semana vira lido', 'nao_lidos=' || v_n);

        update public.personal_profiles set feedback_reminder_enabled = false where profile_id = v_p1;
        delete from public.notifications n where n.user_id = v_ua and n.type = 'checkin_pendente';
        delete from public.weekly_checkins where student_id = v_sa and week_start = v_week;
        perform private.send_feedback_reminders(true);
        select count(*) into v_n from public.notifications n where n.user_id = v_ua and n.type = 'checkin_pendente';
        v_res := v_res || pg_temp.r(v_n = 0, 'Lembrete: desligado pelo Personal, ninguém recebe', 'avisos=' || v_n);
      end;

      -- =================================================================
      -- Q. LEMBRETE DE TREINO E AVISO DE FALTAS — migração 20261003000003
      -- =================================================================
      v_step := 'Q. lembrete de treino e faltas';
      declare
        v_today date := (now() at time zone 'America/Sao_Paulo')::date;
        v_n     int;
        v_cnt   text := 'select count(*) from public.notifications n where n.user_id = %L and n.type = ''lembrete'' and n.data ->> ''kind'' = %L';
      begin
        -- preferências: cada um mexe só no que é seu
        select * into v_r from pg_temp.exec_as(v_ua, format(
          'with u as (update public.profiles set training_reminder_hour = 7 where id = %L returning 1) select count(*) from u', v_ua));
        v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Lembrete de treino: aluno muda o próprio horário', coalesce(v_r.err, 'alterados=' || v_r.n));

        select * into v_r from pg_temp.exec_as(v_ua, format(
          'with u as (update public.profiles set training_reminder_enabled = false where id = %L returning 1) select count(*) from u', v_ub));
        v_res := v_res || pg_temp.r(v_r.err is not null or v_r.n = 0, 'Lembrete de treino: aluno NÃO muda o lembrete de outro aluno', coalesce(v_r.err, 'alterados=' || v_r.n));

        v_tmp := pg_temp.run_as(v_ua, format('update public.profiles set training_reminder_hour = 30 where id = %L', v_ua));
        v_res := v_res || pg_temp.r(v_tmp is not null, 'Lembrete de treino: horário inválido (30h) é recusado', v_tmp);

        select * into v_r from pg_temp.exec_as(v_p1, format(
          'with u as (update public.personal_profiles set absence_alert_days = 3 where profile_id = %L returning 1) select count(*) from u', v_p1));
        v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Aviso de faltas: Personal muda quantas faltas disparam o aviso', coalesce(v_r.err, 'alterados=' || v_r.n));

        select * into v_r from pg_temp.exec_as(v_ua, format(
          'with u as (update public.personal_profiles set absence_alert_enabled = false where profile_id = %L returning 1) select count(*) from u', v_p1));
        v_res := v_res || pg_temp.r(v_r.err is not null or v_r.n = 0, 'Aviso de faltas: aluno NÃO desliga o aviso do Personal', coalesce(v_r.err, 'alterados=' || v_r.n));

        v_tmp := pg_temp.run_as(v_p1, 'select private.send_training_reminders(true)');
        v_res := v_res || pg_temp.r(v_tmp is not null, 'Lembretes: usuário do app NÃO dispara o lembrete de treino', v_tmp);
        v_tmp := pg_temp.run_as(v_p1, 'select private.send_absence_alerts(true)');
        v_res := v_res || pg_temp.r(v_tmp is not null, 'Lembretes: usuário do app NÃO dispara o aviso de faltas', v_tmp);

        -- cenário: aluno A treina todos os dias, começou há 10 dias e não registrou nenhum treino
        update public.students set training_days = '{1,2,3,4,5,6,7}', start_date = v_today - 10 where id = v_sa;
        delete from public.workout_sessions where student_id = v_sa;
        delete from public.notifications where user_id in (v_ua, v_p1) and type = 'lembrete';
        update public.profiles set training_reminder_enabled = true where id = v_ua;
        update public.personal_profiles set absence_alert_enabled = true, absence_alert_days = 2 where profile_id = v_p1;

        perform private.send_training_reminders(true);
        perform private.send_training_reminders(true); -- de novo: não pode duplicar
        execute format(v_cnt, v_ua, 'treino') into v_n;
        v_res := v_res || pg_temp.r(v_n = 1, 'Lembrete de treino: dia combinado sem check-in gera 1 aviso por dia (sem duplicar)', 'avisos=' || v_n);

        perform private.send_absence_alerts(true);
        perform private.send_absence_alerts(true); -- de novo: mesma sequência, sem repetir
        execute format(v_cnt, v_p1, 'faltas') into v_n;
        v_res := v_res || pg_temp.r(v_n = 1, 'Aviso de faltas: Personal recebe 1 aviso por sequência de faltas', 'avisos=' || v_n);

        -- desligado pelo aluno: não recebe
        delete from public.notifications where user_id = v_ua and type = 'lembrete';
        update public.profiles set training_reminder_enabled = false where id = v_ua;
        perform private.send_training_reminders(true);
        execute format(v_cnt, v_ua, 'treino') into v_n;
        v_res := v_res || pg_temp.r(v_n = 0, 'Lembrete de treino: desligado pelo aluno, não recebe', 'avisos=' || v_n);

        -- já fez o check-in hoje: não recebe; e o treino de ontem encerra a sequência de faltas
        update public.profiles set training_reminder_enabled = true where id = v_ua;
        insert into public.workout_sessions (student_id, workout_name_snapshot, started_at) values
          (v_sa, 'Treino teste', now()),
          (v_sa, 'Treino teste', now() - interval '1 day');
        perform private.send_training_reminders(true);
        execute format(v_cnt, v_ua, 'treino') into v_n;
        v_res := v_res || pg_temp.r(v_n = 0, 'Lembrete de treino: quem já fez o check-in hoje não recebe', 'avisos=' || v_n);

        delete from public.notifications where user_id = v_p1 and type = 'lembrete';
        perform private.send_absence_alerts(true);
        execute format(v_cnt, v_p1, 'faltas') into v_n;
        v_res := v_res || pg_temp.r(v_n = 0, 'Aviso de faltas: treinou ontem, não há sequência de faltas', 'avisos=' || v_n);
      end;

      -- =================================================================
      -- R. OBSERVAÇÃO POR SÉRIE — migração 20261012000001
      -- =================================================================
      v_step := 'R. observacao por serie';
      update public.workout_exercises set sets = 3, set_notes = null where id = v_wea1;

      select * into v_r from pg_temp.exec_as(v_p1, format(
        $q$with u as (update public.workout_exercises set set_notes = '{"Aquecimento, carga leve","","Até a falha"}' where id = %L returning 1) select count(*) from u$q$, v_wea1));
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Série: Personal grava observações por série', coalesce(v_r.err, 'alterados=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ua, format(
        $q$select count(*) from public.workout_exercises where id = %L and set_notes[1] = 'Aquecimento, carga leve' and set_notes[3] = 'Até a falha'$q$, v_wea1));
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Série: aluno lê as observações da própria ficha', coalesce(v_r.err, 'visto=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ua, format(
        $q$with u as (update public.workout_exercises set set_notes = '{"mudei"}' where id = %L returning 1) select count(*) from u$q$, v_wea1));
      v_res := v_res || pg_temp.r(v_r.err is not null or v_r.n = 0, 'Série: aluno NÃO altera as observações', coalesce(v_r.err, 'alterados=' || v_r.n));

      select * into v_r from pg_temp.exec_as(v_ub, format(
        $q$select count(*) from public.workout_exercises where id = %L$q$, v_wea1));
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Série: outro aluno não vê a ficha (nem as observações)', coalesce(v_r.err, 'visto=' || v_r.n));

      v_tmp := pg_temp.run_as(v_p1, format(
        $q$update public.workout_exercises set set_notes = '{"a","b","c","d"}' where id = %L$q$, v_wea1));
      v_res := v_res || pg_temp.r(v_tmp is not null, 'Série: mais observações do que séries é recusado', v_tmp);

      v_tmp := pg_temp.run_as(v_p1, format(
        $q$update public.workout_exercises set set_notes = array[repeat('x', 301)] where id = %L$q$, v_wea1));
      v_res := v_res || pg_temp.r(v_tmp is not null, 'Série: observação com mais de 300 caracteres é recusada', v_tmp);

      select * into v_r from pg_temp.exec_as(v_p1, format(
        $q$with u as (update public.workout_exercises set set_notes = null where id = %L returning 1) select count(*) from u$q$, v_wea1));
      v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Série: Personal remove todas as observações', coalesce(v_r.err, 'alterados=' || v_r.n));

      -- ===================================================================
      v_step := 'S. metas do aluno (migração 20261203000001)';
      if to_regclass('public.student_goals') is null then
        v_res := v_res || pg_temp.r(true, 'Metas: testes PULADOS (rode a migração 20261203000001_metas.sql)');
      else
        -- (o id é gerado pelo banco: ninguém tem permissão de escolher o id da meta)
        v_tmp := pg_temp.run_as(v_p1, format(
          $q$insert into public.student_goals (student_id, personal_id, kind, title, target_value) values (%L, %L, 'frequencia', 'Treinar 4x', 4)$q$, v_sa, v_p1));
        v_res := v_res || pg_temp.r(v_tmp is null, 'Metas: Personal cria meta para o próprio aluno', v_tmp);
        select id into v_goal from public.student_goals where student_id = v_sa and title = 'Treinar 4x';

        v_tmp := pg_temp.run_as(v_p1, format(
          $q$insert into public.student_goals (id, student_id, personal_id, kind, title, target_value) values (gen_random_uuid(), %L, %L, 'manual', 'Com id', 1)$q$, v_sa, v_p1));
        v_res := v_res || pg_temp.r(v_tmp is not null, 'Metas: ninguém escolhe o id da meta', v_tmp);

        select * into v_r from pg_temp.exec_as(v_ua, format($q$select count(*) from public.student_goals where id = %L$q$, v_goal));
        v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Metas: aluno vê a própria meta', coalesce(v_r.err, 'visto=' || v_r.n));

        select * into v_r from pg_temp.exec_as(v_ub, format($q$select count(*) from public.student_goals where id = %L$q$, v_goal));
        v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Metas: outro aluno NÃO vê a meta', coalesce(v_r.err, 'visto=' || v_r.n));

        select * into v_r from pg_temp.exec_as(v_p2, format($q$select count(*) from public.student_goals where id = %L$q$, v_goal));
        v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Metas: outro Personal NÃO vê a meta', coalesce(v_r.err, 'visto=' || v_r.n));

        v_tmp := pg_temp.run_as(v_ua, format(
          $q$insert into public.student_goals (student_id, personal_id, kind, title, target_value) values (%L, %L, 'manual', 'Minha meta', 1)$q$, v_sa, v_p1));
        v_res := v_res || pg_temp.r(v_tmp is not null, 'Metas: aluno NÃO cria meta', v_tmp);

        select * into v_r from pg_temp.exec_as(v_ua, format(
          $q$with u as (update public.student_goals set target_value = 1 where id = %L returning 1) select count(*) from u$q$, v_goal));
        v_res := v_res || pg_temp.r(v_r.err is not null or v_r.n = 0, 'Metas: aluno NÃO altera a meta', coalesce(v_r.err, 'alterados=' || v_r.n));

        v_tmp := pg_temp.run_as(v_p2, format(
          $q$insert into public.student_goals (student_id, personal_id, kind, title, target_value) values (%L, %L, 'manual', 'Intrusa', 1)$q$, v_sa, v_p2));
        v_res := v_res || pg_temp.r(v_tmp is not null, 'Metas: outro Personal NÃO cria meta para aluno que não é dele', v_tmp);

        v_tmp := pg_temp.run_as(v_p1, format(
          $q$insert into public.student_goals (student_id, personal_id, kind, title, target_value) values (%L, %L, 'manual', 'Em nome de outro', 1)$q$, v_sa, v_p2));
        v_res := v_res || pg_temp.r(v_tmp is not null, 'Metas: Personal NÃO grava meta em nome de outro Personal', v_tmp);

        v_tmp := pg_temp.run_as(v_p1, format($q$update public.student_goals set kind = 'manual' where id = %L$q$, v_goal));
        v_res := v_res || pg_temp.r(v_tmp is not null, 'Metas: tipo da meta não muda depois de criada', v_tmp);

        select * into v_r from pg_temp.exec_as(v_ua, format(
          $q$with d as (delete from public.student_goals where id = %L returning 1) select count(*) from d$q$, v_goal));
        v_res := v_res || pg_temp.r(v_r.err is not null or v_r.n = 0, 'Metas: aluno NÃO exclui a meta', coalesce(v_r.err, 'excluídos=' || v_r.n));

        select * into v_r from pg_temp.exec_as(v_p1, format(
          $q$with d as (delete from public.student_goals where id = %L returning 1) select count(*) from d$q$, v_goal));
        v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Metas: Personal exclui a meta', coalesce(v_r.err, 'excluídos=' || v_r.n));
      end if;

      -- ===================================================================
      v_step := 'T. hidratação (migração 20261206000001)';
      if to_regclass('public.water_logs') is null then
        v_res := v_res || pg_temp.r(true, 'Hidratação: testes PULADOS (rode a migração 20261206000001_hidratacao.sql)');
      else
        -- meta (só o Personal do aluno)
        v_tmp := pg_temp.run_as(v_p1, format(
          $q$insert into public.hydration_goals (student_id, personal_id, goal_ml) values (%L, %L, 2500)$q$, v_sa, v_p1));
        v_res := v_res || pg_temp.r(v_tmp is null, 'Água: Personal define a meta do próprio aluno', v_tmp);

        v_tmp := pg_temp.run_as(v_p2, format(
          $q$insert into public.hydration_goals (student_id, personal_id, goal_ml) values (%L, %L, 2000)$q$, v_sb, v_p2));
        v_res := v_res || pg_temp.r(v_tmp is not null, 'Água: outro Personal NÃO define meta de aluno que não é dele', v_tmp);

        select * into v_r from pg_temp.exec_as(v_ua, format(
          $q$with u as (update public.hydration_goals set goal_ml = 500 where student_id = %L returning 1) select count(*) from u$q$, v_sa));
        v_res := v_res || pg_temp.r(v_r.err is not null or v_r.n = 0, 'Água: aluno NÃO altera a própria meta', coalesce(v_r.err, 'alterados=' || v_r.n));

        select * into v_r from pg_temp.exec_as(v_ub, format($q$select count(*) from public.hydration_goals where student_id = %L$q$, v_sa));
        v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Água: outro aluno NÃO vê a meta', coalesce(v_r.err, 'visto=' || v_r.n));

        v_tmp := pg_temp.run_as(v_p1, format($q$update public.hydration_goals set student_id = %L where student_id = %L$q$, v_sb, v_sa));
        v_res := v_res || pg_temp.r(v_tmp is not null, 'Água: a meta não troca de aluno', v_tmp);

        -- registros (só o próprio aluno)
        v_tmp := pg_temp.run_as(v_ua, format(
          $q$insert into public.water_logs (id, student_id, amount_ml) values ('00000000-0000-4000-8000-00000000a901', %L, 300)$q$, v_sa));
        v_res := v_res || pg_temp.r(v_tmp is null, 'Água: aluno registra água para si', v_tmp);

        v_tmp := pg_temp.run_as(v_ua, format(
          $q$insert into public.water_logs (student_id, amount_ml) values (%L, 300)$q$, v_sb));
        v_res := v_res || pg_temp.r(v_tmp is not null, 'Água: aluno NÃO registra água para outro aluno', v_tmp);

        v_tmp := pg_temp.run_as(v_p1, format(
          $q$insert into public.water_logs (student_id, amount_ml) values (%L, 300)$q$, v_sa));
        v_res := v_res || pg_temp.r(v_tmp is not null, 'Água: Personal NÃO registra água pelo aluno', v_tmp);

        v_tmp := pg_temp.run_as(v_ua, format(
          $q$insert into public.water_logs (student_id, amount_ml, logged_at) values (%L, 300, now() - interval '3 days')$q$, v_sa));
        v_res := v_res || pg_temp.r(v_tmp is not null, 'Água: aluno NÃO escolhe a data do registro', v_tmp);

        v_tmp := pg_temp.run_as(v_ua, format(
          $q$insert into public.water_logs (student_id, amount_ml) values (%L, 99999)$q$, v_sa));
        v_res := v_res || pg_temp.r(v_tmp is not null, 'Água: quantidade absurda é recusada', v_tmp);

        select * into v_r from pg_temp.exec_as(v_p1, $q$select count(*) from public.water_logs where id = '00000000-0000-4000-8000-00000000a901'$q$);
        v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Água: Personal vê os registros do aluno', coalesce(v_r.err, 'visto=' || v_r.n));

        select * into v_r from pg_temp.exec_as(v_ub, $q$select count(*) from public.water_logs where id = '00000000-0000-4000-8000-00000000a901'$q$);
        v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Água: outro aluno NÃO vê os registros', coalesce(v_r.err, 'visto=' || v_r.n));

        select * into v_r from pg_temp.exec_as(v_p2, $q$select count(*) from public.water_logs where id = '00000000-0000-4000-8000-00000000a901'$q$);
        v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Água: outro Personal NÃO vê os registros', coalesce(v_r.err, 'visto=' || v_r.n));

        select * into v_r from pg_temp.exec_as(v_ua,
          $q$with u as (update public.water_logs set amount_ml = 3000 where id = '00000000-0000-4000-8000-00000000a901' returning 1) select count(*) from u$q$);
        v_res := v_res || pg_temp.r(v_r.err is not null or v_r.n = 0, 'Água: registro não é alterado (só desfeito)', coalesce(v_r.err, 'alterados=' || v_r.n));

        select * into v_r from pg_temp.exec_as(v_p1,
          $q$with d as (delete from public.water_logs where id = '00000000-0000-4000-8000-00000000a901' returning 1) select count(*) from d$q$);
        v_res := v_res || pg_temp.r(v_r.err is not null or v_r.n = 0, 'Água: Personal NÃO apaga registro do aluno', coalesce(v_r.err, 'excluídos=' || v_r.n));

        update public.water_logs set logged_at = now() - interval '3 days' where id = '00000000-0000-4000-8000-00000000a901';
        select * into v_r from pg_temp.exec_as(v_ua,
          $q$with d as (delete from public.water_logs where id = '00000000-0000-4000-8000-00000000a901' returning 1) select count(*) from d$q$);
        v_res := v_res || pg_temp.r(v_r.err is not null or v_r.n = 0, 'Água: histórico antigo (mais de 48 h) não é apagado', coalesce(v_r.err, 'excluídos=' || v_r.n));

        update public.water_logs set logged_at = now() where id = '00000000-0000-4000-8000-00000000a901';
        select * into v_r from pg_temp.exec_as(v_ua,
          $q$with d as (delete from public.water_logs where id = '00000000-0000-4000-8000-00000000a901' returning 1) select count(*) from d$q$);
        v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Água: aluno desfaz o registro de hoje', coalesce(v_r.err, 'excluídos=' || v_r.n));

        -- lembretes (preferência do próprio aluno)
        select * into v_r from pg_temp.exec_as(v_ua, format(
          $q$with u as (update public.profiles set water_reminder_hours = '{8,10}', water_quiet_start = 23, water_quiet_end = 6 where id = %L returning 1) select count(*) from u$q$, v_ua));
        v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Água: aluno escolhe horários e descanso dos lembretes', coalesce(v_r.err, 'alterados=' || v_r.n));

        v_tmp := pg_temp.run_as(v_ua, format($q$update public.profiles set water_reminder_hours = '{25}' where id = %L$q$, v_ua));
        v_res := v_res || pg_temp.r(v_tmp is not null, 'Água: hora inválida de lembrete é recusada', v_tmp);

        select * into v_r from pg_temp.exec_as(v_ua, format(
          $q$with u as (update public.profiles set water_reminder_enabled = false where id = %L returning 1) select count(*) from u$q$, v_ub));
        v_res := v_res || pg_temp.r(v_r.err is not null or v_r.n = 0, 'Água: aluno NÃO mexe nos lembretes de outro', coalesce(v_r.err, 'alterados=' || v_r.n));

        v_res := v_res || pg_temp.r(private.in_quiet_hours(23, 22, 7) and private.in_quiet_hours(3, 22, 7)
                                    and not private.in_quiet_hours(9, 22, 7) and not private.in_quiet_hours(9, 0, 0),
                                    'Água: período de descanso que atravessa a meia-noite');

        v_tmp := pg_temp.run_as(v_ua, 'select private.send_water_reminders(true)');
        v_res := v_res || pg_temp.r(v_tmp is not null, 'Água: aluno NÃO dispara lembretes manualmente', v_tmp);
      end if;

      -- ===================================================================
      v_step := 'U. orientações de alimentação (migração 20261206000003)';
      if to_regclass('public.meal_plans') is null then
        v_res := v_res || pg_temp.r(true, 'Alimentação: testes PULADOS (rode a migração 20261206000003_alimentacao.sql)');
      else
        -- tabela de alimentos
        v_tmp := pg_temp.run_as(v_p1, format(
          $q$insert into public.foods (owner_id, name, category, kcal, protein_g) values (%L, 'Frango teste', 'proteinas', 165, 31)$q$, v_p1));
        v_res := v_res || pg_temp.r(v_tmp is null, 'Alimentos: Personal cadastra alimento', v_tmp);

        v_tmp := pg_temp.run_as(v_ua, format(
          $q$insert into public.foods (owner_id, name, kcal) values (%L, 'Do aluno', 100)$q$, v_ua));
        v_res := v_res || pg_temp.r(v_tmp is not null, 'Alimentos: aluno NÃO cadastra alimento', v_tmp);

        v_tmp := pg_temp.run_as(v_p2, format(
          $q$insert into public.foods (owner_id, name, kcal) values (%L, 'Em nome de outro', 100)$q$, v_p1));
        v_res := v_res || pg_temp.r(v_tmp is not null, 'Alimentos: Personal NÃO cadastra em nome de outro', v_tmp);

        select * into v_r from pg_temp.exec_as(v_ua, $q$select count(*) from public.foods where name = 'Frango teste'$q$);
        v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Alimentos: aluno vê a tabela do próprio Personal', coalesce(v_r.err, 'visto=' || v_r.n));

        select * into v_r from pg_temp.exec_as(v_p2, $q$select count(*) from public.foods where name = 'Frango teste'$q$);
        v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Alimentos: outro Personal NÃO vê a tabela', coalesce(v_r.err, 'visto=' || v_r.n));

        select * into v_r from pg_temp.exec_as(v_ua,
          $q$with u as (update public.foods set kcal = 1 where name = 'Frango teste' returning 1) select count(*) from u$q$);
        v_res := v_res || pg_temp.r(v_r.err is not null or v_r.n = 0, 'Alimentos: aluno NÃO altera alimento', coalesce(v_r.err, 'alterados=' || v_r.n));

        -- planejamento: rascunho → itens → publicar
        v_tmp := pg_temp.run_as(v_p1, format(
          $q$insert into public.meal_plans (id, student_id, personal_id, title) values ('00000000-0000-4000-8000-0000000b0001', %L, %L, 'Semana 1')$q$, v_sa, v_p1));
        v_res := v_res || pg_temp.r(v_tmp is null, 'Alimentação: Personal cria planejamento (rascunho)', v_tmp);

        v_tmp := pg_temp.run_as(v_p2, format(
          $q$insert into public.meal_plans (student_id, personal_id, title) values (%L, %L, 'Intruso')$q$, v_sa, v_p2));
        v_res := v_res || pg_temp.r(v_tmp is not null, 'Alimentação: outro Personal NÃO cria planejamento para o aluno', v_tmp);

        v_tmp := pg_temp.run_as(v_p1,
          $q$insert into public.meal_plan_meals (id, plan_id, weekday, meal_type, time_of_day) values ('00000000-0000-4000-8000-0000000b0002', '00000000-0000-4000-8000-0000000b0001', 1, 'almoco', '12:30')$q$);
        v_res := v_res || pg_temp.r(v_tmp is null, 'Alimentação: Personal adiciona refeição', v_tmp);

        v_tmp := pg_temp.run_as(v_p1,
          $q$insert into public.meal_plan_items (meal_id, name, quantity_g, kcal) values ('00000000-0000-4000-8000-0000000b0002', 'Arroz', 100, 130)$q$);
        v_res := v_res || pg_temp.r(v_tmp is null, 'Alimentação: Personal adiciona alimento à refeição', v_tmp);

        select * into v_r from pg_temp.exec_as(v_ua, $q$select count(*) from public.meal_plans where id = '00000000-0000-4000-8000-0000000b0001'$q$);
        v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Alimentação: aluno NÃO vê rascunho', coalesce(v_r.err, 'visto=' || v_r.n));

        select * into v_r from pg_temp.exec_as(v_ua, $q$select count(*) from public.meal_plan_items where name = 'Arroz'$q$);
        v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Alimentação: aluno NÃO vê alimentos de rascunho', coalesce(v_r.err, 'visto=' || v_r.n));

        v_tmp := pg_temp.run_as(v_p1, $q$update public.meal_plans set status = 'ativo' where id = '00000000-0000-4000-8000-0000000b0001'$q$);
        v_res := v_res || pg_temp.r(v_tmp is null, 'Alimentação: Personal publica o planejamento', v_tmp);

        select count(*) into v_n2 from public.notifications n
         where n.user_id = v_ua and n.type = 'lembrete' and n.data ->> 'kind' = 'alimentacao';
        v_res := v_res || pg_temp.r(v_n2 = 1, 'Alimentação: aluno recebe aviso ao publicar', 'avisos=' || v_n2);

        select * into v_r from pg_temp.exec_as(v_ua, $q$select count(*) from public.meal_plan_items where name = 'Arroz'$q$);
        v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Alimentação: aluno vê o planejamento publicado', coalesce(v_r.err, 'visto=' || v_r.n));

        select * into v_r from pg_temp.exec_as(v_ub, $q$select count(*) from public.meal_plan_items where name = 'Arroz'$q$);
        v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Alimentação: outro aluno NÃO vê', coalesce(v_r.err, 'visto=' || v_r.n));

        select * into v_r from pg_temp.exec_as(v_p2, $q$select count(*) from public.meal_plan_items where name = 'Arroz'$q$);
        v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 0, 'Alimentação: outro Personal NÃO vê', coalesce(v_r.err, 'visto=' || v_r.n));

        select * into v_r from pg_temp.exec_as(v_ua,
          $q$with u as (update public.meal_plan_items set kcal = 1 where name = 'Arroz' returning 1) select count(*) from u$q$);
        v_res := v_res || pg_temp.r(v_r.err is not null or v_r.n = 0, 'Alimentação: aluno NÃO altera o planejamento', coalesce(v_r.err, 'alterados=' || v_r.n));

        v_tmp := pg_temp.run_as(v_ua,
          $q$insert into public.meal_plan_meals (plan_id, weekday, meal_type) values ('00000000-0000-4000-8000-0000000b0001', 2, 'jantar')$q$);
        v_res := v_res || pg_temp.r(v_tmp is not null, 'Alimentação: aluno NÃO adiciona refeição', v_tmp);

        v_tmp := pg_temp.run_as(v_p1, $q$update public.meal_plans set status = 'rascunho' where id = '00000000-0000-4000-8000-0000000b0001'$q$);
        v_res := v_res || pg_temp.r(v_tmp is not null, 'Alimentação: publicado não volta a ser rascunho', v_tmp);

        v_tmp := pg_temp.run_as(v_p1,
          $q$update public.meal_plan_meals set image_path = 'outro/lugar/foto.webp' where id = '00000000-0000-4000-8000-0000000b0002'$q$);
        v_res := v_res || pg_temp.r(v_tmp is not null, 'Alimentação: imagem fora da pasta da refeição é recusada', v_tmp);

        -- publicar outro encerra o anterior (histórico)
        v_tmp := pg_temp.run_as(v_p1, format(
          $q$insert into public.meal_plans (student_id, personal_id, title, status) values (%L, %L, 'Semana 2', 'ativo')$q$, v_sa, v_p1));
        select status::text into v_tmp2 from public.meal_plans where id = '00000000-0000-4000-8000-0000000b0001';
        v_res := v_res || pg_temp.r(v_tmp is null and v_tmp2 = 'encerrado', 'Alimentação: publicar outro encerra o anterior (vira histórico)', coalesce(v_tmp, 'anterior=' || v_tmp2));

        select * into v_r from pg_temp.exec_as(v_ua, $q$select count(*) from public.meal_plans where id = '00000000-0000-4000-8000-0000000b0001'$q$);
        v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Alimentação: aluno vê o histórico (encerrado)', coalesce(v_r.err, 'visto=' || v_r.n));

        select * into v_r from pg_temp.exec_as(v_ua,
          $q$with d as (delete from public.meal_plans where id = '00000000-0000-4000-8000-0000000b0001' returning 1) select count(*) from d$q$);
        v_res := v_res || pg_temp.r(v_r.err is not null or v_r.n = 0, 'Alimentação: aluno NÃO exclui planejamento', coalesce(v_r.err, 'excluídos=' || v_r.n));

        select * into v_r from pg_temp.exec_as(v_p1,
          $q$with d as (delete from public.meal_plans where id = '00000000-0000-4000-8000-0000000b0001' returning 1) select count(*) from d$q$);
        v_res := v_res || pg_temp.r(v_r.err is null and v_r.n = 1, 'Alimentação: Personal exclui planejamento (refeições juntas)', coalesce(v_r.err, 'excluídos=' || v_r.n));
      end if;

      -- fim: desfaz TUDO (fixtures incluídas)
      raise exception '__rollback__';
    exception when others then
      if sqlerrm <> '__rollback__' then
        v_res := v_res || pg_temp.r(false, 'ERRO INESPERADO no passo: ' || v_step, sqlstate || ' - ' || sqlerrm);
      end if;
    end;

    insert into pg_temp.teste_resultado (n, status, teste, detalhe)
    select ord::int,
          case when (e ->> 'ok')::boolean then 'OK' else 'FALHOU' end,
          e ->> 'desc',
          e ->> 'detail'
    from jsonb_array_elements(v_res) with ordinality as t(e, ord);
end;
$test$;

-- ---- resultado -------------------------------------------------------
select n, status, teste, detalhe
from (
  select 0 as n,
         case when count(*) filter (where status = 'FALHOU') = 0 then 'OK' else 'FALHOU' end as status,
         'RESUMO' as teste,
         count(*)::text || ' testes, ' || count(*) filter (where status = 'FALHOU')::text || ' falha(s)' as detalhe
    from pg_temp.teste_resultado
  union all
  select n, status, teste, detalhe from pg_temp.teste_resultado
) q
-- falhas primeiro (logo abaixo do RESUMO), depois o resto na ordem
order by (n > 0 and status = 'OK'), n;
