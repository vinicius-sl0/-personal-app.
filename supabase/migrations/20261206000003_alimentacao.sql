-- =====================================================================
-- 20261206000003_alimentacao.sql  |  Plataforma Personal Trainer
--
-- NUTRIÇÃO — ETAPA 2: ORIENTAÇÕES DE ALIMENTAÇÃO (planejamento semanal)
-- IMPORTANTE (decisão do usuário, 2026-12-06): o app mostra "orientações gerais / sugestões de
-- alimentação", NUNCA "dieta" — prescrever dieta é atividade exclusiva de nutricionista
-- (Lei 8.234/1991). As telas trazem o aviso fixo de que não substitui o nutricionista.
--
--   foods               → tabela de alimentos do Personal (valores por 100 g)
--   meal_plans          → planejamento de um aluno: rascunho → ativo → encerrado (histórico)
--   meal_plan_meals     → refeições de cada dia da semana (tipo, horário, nome, observação, imagem)
--   meal_plan_items     → alimentos da refeição; kcal/macros calculados pelo app NO MOMENTO de salvar
--                         (cópia dos valores: editar a tabela de alimentos não muda planos antigos)
--   bucket meal-images  → imagens das refeições (privado): {student_id}/{plan_id}/{meal_id}/{arquivo}
--
-- Aluno vê só os próprios planejamentos publicados (ativo/encerrado) — rascunho só o Personal.
-- Segurança em camadas: GRANT por coluna → RLS → triggers/CHECKs. Rode UMA vez no SQL Editor.
-- Depois: rode de novo o scripts/08_testes_permissoes.sql.
-- =====================================================================

do $$ begin
  create type public.food_category as enum ('proteinas', 'carboidratos', 'gorduras', 'frutas', 'vegetais', 'laticinios', 'bebidas', 'outros');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.meal_plan_status as enum ('rascunho', 'ativo', 'encerrado');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.meal_type as enum ('cafe_manha', 'lanche_manha', 'almoco', 'lanche_tarde', 'jantar', 'ceia');
exception when duplicate_object then null;
end $$;

-- ---------------------------------------------------------------------
-- Funções de apoio
-- ---------------------------------------------------------------------
-- Personal do aluno logado (para o aluno ler a tabela de alimentos do Personal dele)
create or replace function private.my_personal_id()
returns uuid
language sql stable security definer set search_path = ''
as $$
  select s.personal_id from public.students s where s.id = (select private.my_student_id())
$$;

-- ---------------------------------------------------------------------
-- 1. Tabela de alimentos (do Personal)
-- ---------------------------------------------------------------------
create table if not exists public.foods (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references public.profiles (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 2 and 80),
  category    public.food_category not null default 'outros',
  kcal        numeric(6,1) not null check (kcal between 0 and 900),        -- por 100 g
  protein_g   numeric(5,1) not null default 0 check (protein_g between 0 and 100),
  carb_g      numeric(5,1) not null default 0 check (carb_g between 0 and 100),
  fat_g       numeric(5,1) not null default 0 check (fat_g between 0 and 100),
  household   text check (household is null or char_length(household) <= 60), -- medida caseira: "1 ovo ≈ 50 g"
  is_archived boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
comment on table public.foods is 'Tabela de alimentos do Personal (valores por 100 g).';

create unique index if not exists foods_owner_name_uq on public.foods (owner_id, lower(btrim(name)));
create index if not exists foods_owner_idx on public.foods (owner_id, category, name);

drop trigger if exists set_updated_at on public.foods;
create trigger set_updated_at before update on public.foods
  for each row execute function private.set_updated_at();

alter table public.foods enable row level security;
revoke all on public.foods from anon, authenticated;
grant select, delete on public.foods to authenticated;
grant insert (owner_id, name, category, kcal, protein_g, carb_g, fat_g, household) on public.foods to authenticated;
grant update (name, category, kcal, protein_g, carb_g, fat_g, household, is_archived) on public.foods to authenticated;
grant all on public.foods to service_role;

drop policy if exists foods_select on public.foods;
create policy foods_select on public.foods
  for select to authenticated
  using (owner_id = (select auth.uid()) or owner_id = (select private.my_personal_id()));

drop policy if exists foods_insert on public.foods;
create policy foods_insert on public.foods
  for insert to authenticated
  with check (owner_id = (select auth.uid()) and (select private.is_personal()));

drop policy if exists foods_update on public.foods;
create policy foods_update on public.foods
  for update to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_personal()))
  with check (owner_id = (select auth.uid()) and (select private.is_personal()));

drop policy if exists foods_delete on public.foods;
create policy foods_delete on public.foods
  for delete to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_personal()));

-- ---------------------------------------------------------------------
-- 2. Planejamentos
-- ---------------------------------------------------------------------
create table if not exists public.meal_plans (
  id           uuid primary key default gen_random_uuid(),
  student_id   uuid not null references public.students (id) on delete cascade,
  personal_id  uuid not null references public.profiles (id) on delete cascade,
  title        text not null check (char_length(btrim(title)) between 2 and 120),
  notes        text check (notes is null or char_length(notes) <= 2000),
  status       public.meal_plan_status not null default 'rascunho',
  activated_at timestamptz,
  ended_at     timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
comment on table public.meal_plans is 'Orientações de alimentação semanais do aluno (não é dieta). Só um ativo por aluno.';

create index if not exists meal_plans_student_idx on public.meal_plans (student_id, status, created_at desc);
create unique index if not exists meal_plans_one_active_uq on public.meal_plans (student_id) where status = 'ativo';

-- Datas e transições: publicar (ativo) encerra o planejamento ativo anterior do mesmo aluno;
-- depois de publicado, não volta a ser rascunho (o aluno já viu).
create or replace function private.meal_plans_before_write()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and old.status <> 'rascunho' and new.status = 'rascunho' then
    raise exception 'Planejamento publicado não volta a ser rascunho' using errcode = '42501';
  end if;

  if new.status = 'ativo' and (tg_op = 'INSERT' or old.status <> 'ativo') then
    update public.meal_plans
       set status = 'encerrado'
     where student_id = new.student_id and status = 'ativo' and id <> new.id;
    new.activated_at := now();
    new.ended_at := null;
  elsif new.status = 'encerrado' and (tg_op = 'INSERT' or old.status <> 'encerrado') then
    new.ended_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists meal_plans_before_write on public.meal_plans;
create trigger meal_plans_before_write before insert or update on public.meal_plans
  for each row execute function private.meal_plans_before_write();

drop trigger if exists set_updated_at on public.meal_plans;
create trigger set_updated_at before update on public.meal_plans
  for each row execute function private.set_updated_at();

-- Publicou: o aluno recebe um aviso (no app e no celular, pelo trigger de push já existente).
create or replace function private.meal_plans_notify()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid;
begin
  if new.status = 'ativo' and (tg_op = 'INSERT' or old.status <> 'ativo') then
    select s.user_id into v_user from public.students s where s.id = new.student_id and s.status = 'ativo';
    if v_user is not null then
      perform private.notify(
        v_user, 'lembrete', 'Novas orientações de alimentação',
        'Seu Personal publicou orientações de alimentação para você.',
        jsonb_build_object('kind', 'alimentacao', 'plan_id', new.id), '/aluno/nutricao');
    end if;
  end if;
  return null;
end;
$$;
revoke execute on function private.meal_plans_notify() from public, anon, authenticated;

drop trigger if exists meal_plans_notify on public.meal_plans;
create trigger meal_plans_notify after insert or update of status on public.meal_plans
  for each row execute function private.meal_plans_notify();

alter table public.meal_plans enable row level security;
revoke all on public.meal_plans from anon, authenticated;
grant select, delete on public.meal_plans to authenticated;
grant insert (id, student_id, personal_id, title, notes, status) on public.meal_plans to authenticated;
grant update (title, notes, status) on public.meal_plans to authenticated;
grant all on public.meal_plans to service_role;

drop policy if exists meal_plans_select on public.meal_plans;
create policy meal_plans_select on public.meal_plans
  for select to authenticated
  using (private.is_personal_of_student(student_id)
         or (private.is_own_student(student_id) and status <> 'rascunho'));

drop policy if exists meal_plans_insert on public.meal_plans;
create policy meal_plans_insert on public.meal_plans
  for insert to authenticated
  with check (personal_id = (select auth.uid()) and private.is_personal_of_student(student_id));

drop policy if exists meal_plans_update on public.meal_plans;
create policy meal_plans_update on public.meal_plans
  for update to authenticated
  using (personal_id = (select auth.uid()) and private.is_personal_of_student(student_id))
  with check (personal_id = (select auth.uid()) and private.is_personal_of_student(student_id));

drop policy if exists meal_plans_delete on public.meal_plans;
create policy meal_plans_delete on public.meal_plans
  for delete to authenticated
  using (personal_id = (select auth.uid()) and private.is_personal_of_student(student_id));

-- Quem pode ver / editar um planejamento (usado pelas tabelas filhas e pelo Storage).
create or replace function private.can_view_meal_plan(p_plan_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select private.is_personal_of_student(p.student_id)
           or (private.is_own_student(p.student_id) and p.status <> 'rascunho')
      from public.meal_plans p where p.id = p_plan_id), false)
$$;

create or replace function private.can_edit_meal_plan(p_plan_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select p.personal_id = (select auth.uid()) and private.is_personal_of_student(p.student_id)
      from public.meal_plans p where p.id = p_plan_id), false)
$$;

create or replace function private.meal_plan_student(p_plan_id uuid)
returns uuid
language sql stable security definer set search_path = ''
as $$
  select p.student_id from public.meal_plans p where p.id = p_plan_id
$$;

-- ---------------------------------------------------------------------
-- 3. Refeições (por dia da semana; ISO 1 = segunda ... 7 = domingo)
-- ---------------------------------------------------------------------
create table if not exists public.meal_plan_meals (
  id          uuid primary key default gen_random_uuid(),
  plan_id     uuid not null references public.meal_plans (id) on delete cascade,
  weekday     smallint not null check (weekday between 1 and 7),
  meal_type   public.meal_type not null,
  time_of_day time,
  name        text check (name is null or char_length(btrim(name)) between 1 and 80),
  notes       text check (notes is null or char_length(notes) <= 1000),
  image_path  text,
  position    smallint not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists meal_plan_meals_plan_idx on public.meal_plan_meals (plan_id, weekday, time_of_day);

drop trigger if exists set_updated_at on public.meal_plan_meals;
create trigger set_updated_at before update on public.meal_plan_meals
  for each row execute function private.set_updated_at();

-- A imagem precisa estar na pasta desta refeição: {aluno}/{planejamento}/{refeição}/arquivo
create or replace function private.meal_plan_meals_check_image()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.image_path is not null
     and new.image_path not like (private.meal_plan_student(new.plan_id)::text || '/' || new.plan_id::text || '/' || new.id::text || '/%') then
    raise exception 'IMAGEM_INVALIDA: a imagem precisa estar na pasta desta refeição' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists meal_plan_meals_check_image on public.meal_plan_meals;
create trigger meal_plan_meals_check_image before insert or update of image_path on public.meal_plan_meals
  for each row execute function private.meal_plan_meals_check_image();

alter table public.meal_plan_meals enable row level security;
revoke all on public.meal_plan_meals from anon, authenticated;
grant select, delete on public.meal_plan_meals to authenticated;
grant insert (id, plan_id, weekday, meal_type, time_of_day, name, notes, position) on public.meal_plan_meals to authenticated;
grant update (weekday, meal_type, time_of_day, name, notes, image_path, position) on public.meal_plan_meals to authenticated;
grant all on public.meal_plan_meals to service_role;

drop policy if exists meal_plan_meals_select on public.meal_plan_meals;
create policy meal_plan_meals_select on public.meal_plan_meals
  for select to authenticated using (private.can_view_meal_plan(plan_id));

drop policy if exists meal_plan_meals_insert on public.meal_plan_meals;
create policy meal_plan_meals_insert on public.meal_plan_meals
  for insert to authenticated with check (private.can_edit_meal_plan(plan_id));

drop policy if exists meal_plan_meals_update on public.meal_plan_meals;
create policy meal_plan_meals_update on public.meal_plan_meals
  for update to authenticated using (private.can_edit_meal_plan(plan_id)) with check (private.can_edit_meal_plan(plan_id));

drop policy if exists meal_plan_meals_delete on public.meal_plan_meals;
create policy meal_plan_meals_delete on public.meal_plan_meals
  for delete to authenticated using (private.can_edit_meal_plan(plan_id));

create or replace function private.meal_plan_of_meal(p_meal_id uuid)
returns uuid
language sql stable security definer set search_path = ''
as $$
  select m.plan_id from public.meal_plan_meals m where m.id = p_meal_id
$$;

-- ---------------------------------------------------------------------
-- 4. Alimentos de cada refeição (valores copiados no momento de salvar)
-- ---------------------------------------------------------------------
create table if not exists public.meal_plan_items (
  id          uuid primary key default gen_random_uuid(),
  meal_id     uuid not null references public.meal_plan_meals (id) on delete cascade,
  food_id     uuid references public.foods (id) on delete set null,
  name        text not null check (char_length(btrim(name)) between 1 and 80),
  quantity_g  numeric(6,1) check (quantity_g is null or (quantity_g > 0 and quantity_g <= 5000)),
  portion     text check (portion is null or char_length(portion) <= 60),  -- ex.: "2 colheres de sopa"
  kcal        numeric(7,1) check (kcal is null or kcal between 0 and 10000),
  protein_g   numeric(6,1) check (protein_g is null or protein_g between 0 and 1000),
  carb_g      numeric(6,1) check (carb_g is null or carb_g between 0 and 1000),
  fat_g       numeric(6,1) check (fat_g is null or fat_g between 0 and 1000),
  position    smallint not null default 0,
  created_at  timestamptz not null default now()
);
create index if not exists meal_plan_items_meal_idx on public.meal_plan_items (meal_id, position);

alter table public.meal_plan_items enable row level security;
revoke all on public.meal_plan_items from anon, authenticated;
grant select, delete on public.meal_plan_items to authenticated;
grant insert (id, meal_id, food_id, name, quantity_g, portion, kcal, protein_g, carb_g, fat_g, position) on public.meal_plan_items to authenticated;
grant update (food_id, name, quantity_g, portion, kcal, protein_g, carb_g, fat_g, position) on public.meal_plan_items to authenticated;
grant all on public.meal_plan_items to service_role;

drop policy if exists meal_plan_items_select on public.meal_plan_items;
create policy meal_plan_items_select on public.meal_plan_items
  for select to authenticated using (private.can_view_meal_plan(private.meal_plan_of_meal(meal_id)));

drop policy if exists meal_plan_items_insert on public.meal_plan_items;
create policy meal_plan_items_insert on public.meal_plan_items
  for insert to authenticated with check (private.can_edit_meal_plan(private.meal_plan_of_meal(meal_id)));

drop policy if exists meal_plan_items_update on public.meal_plan_items;
create policy meal_plan_items_update on public.meal_plan_items
  for update to authenticated
  using (private.can_edit_meal_plan(private.meal_plan_of_meal(meal_id)))
  with check (private.can_edit_meal_plan(private.meal_plan_of_meal(meal_id)));

drop policy if exists meal_plan_items_delete on public.meal_plan_items;
create policy meal_plan_items_delete on public.meal_plan_items
  for delete to authenticated using (private.can_edit_meal_plan(private.meal_plan_of_meal(meal_id)));

-- ---------------------------------------------------------------------
-- 5. Imagens das refeições (bucket PRIVADO; acesso por link temporário)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('meal-images', 'meal-images', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists app_meal_images_select on storage.objects;
create policy app_meal_images_select on storage.objects
  for select to authenticated
  using (bucket_id = 'meal-images' and private.can_view_meal_plan(private.storage_uuid(name, 2)));

drop policy if exists app_meal_images_insert on storage.objects;
create policy app_meal_images_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'meal-images'
    and private.can_edit_meal_plan(private.storage_uuid(name, 2))
    and private.storage_uuid(name, 1) = private.meal_plan_student(private.storage_uuid(name, 2))
    and private.meal_plan_of_meal(private.storage_uuid(name, 3)) = private.storage_uuid(name, 2)
  );

drop policy if exists app_meal_images_delete on storage.objects;
create policy app_meal_images_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'meal-images' and private.can_edit_meal_plan(private.storage_uuid(name, 2)));
