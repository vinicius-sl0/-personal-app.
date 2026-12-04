-- =====================================================================
-- 13_calorias_padrao.sql  |  Plataforma Personal Trainer
-- Preenche "Calorias estimadas por minuto" (exercises.kcal_per_min) com
-- VALORES PADRÃO, conforme o grupo muscular principal e o equipamento.
--
-- • Só preenche exercícios com o campo EM BRANCO: o que o Personal já
--   preencheu à mão NÃO é alterado. Pode rodar de novo sem problema.
-- • São médias aproximadas para um adulto de ~70 kg, já contando o descanso
--   entre as séries. Servem só para as "Calorias estimadas" (sempre com "≈").
--   Qualquer exercício pode ser ajustado depois em Exercícios → Editar.
--
-- PASSO A PASSO (SQL Editor do Supabase, uma query nova para cada parte)
--  PARTE 1) Rode só a PARTE 1: mostra o valor que cada exercício vai receber.
--           Nada é alterado.
--  PARTE 2) Conferiu? Rode a PARTE 2 para gravar.
--
-- Valores (kcal por minuto):
--   Equipamento esteira ou bicicleta, ou grupo Cardio ........ 9
--   Kettlebell, ou grupo Corpo inteiro ........................ 8
--   Quadríceps, Glúteos, Posteriores de coxa .................. 7
--   Costas, Peito, Lombar ..................................... 6
--   Ombros, Trapézio .......................................... 5
--   Bíceps, Tríceps, Antebraço, Abdômen, Panturrilhas ......... 4
--   Exercício sem grupo principal ............................. 5
-- =====================================================================


-- ===================== PARTE 1: conferir (só leitura) =====================
with padrao as (
  select e.id, e.name, mg.name as grupo, eq.name as equipamento,
         case
           when eq.slug in ('esteira', 'bicicleta') or mg.slug = 'cardio'     then 9
           when eq.slug = 'kettlebell' or mg.slug = 'corpo_inteiro'           then 8
           when mg.slug in ('quadriceps', 'gluteos', 'posteriores_coxa')      then 7
           when mg.slug in ('costas', 'peito', 'lombar')                      then 6
           when mg.slug in ('ombros', 'trapezio')                             then 5
           when mg.slug in ('biceps', 'triceps', 'antebraco', 'abdomen', 'panturrilhas') then 4
           else 5
         end as kcal_por_min
    from public.exercises e
    left join public.muscle_groups mg on mg.id = e.primary_muscle_group_id
    left join public.equipment     eq on eq.id = e.equipment_id
   where e.kcal_per_min is null
)
select grupo, equipamento, kcal_por_min, count(*) as exercicios,
       string_agg(name, ', ' order by name) as nomes
  from padrao
 group by grupo, equipamento, kcal_por_min
 order by kcal_por_min desc, grupo, equipamento;


-- ===================== PARTE 2: gravar =====================
update public.exercises e
   set kcal_per_min = case
           when eq.slug in ('esteira', 'bicicleta') or mg.slug = 'cardio'     then 9
           when eq.slug = 'kettlebell' or mg.slug = 'corpo_inteiro'           then 8
           when mg.slug in ('quadriceps', 'gluteos', 'posteriores_coxa')      then 7
           when mg.slug in ('costas', 'peito', 'lombar')                      then 6
           when mg.slug in ('ombros', 'trapezio')                             then 5
           when mg.slug in ('biceps', 'triceps', 'antebraco', 'abdomen', 'panturrilhas') then 4
           else 5
         end
  from public.exercises x
  left join public.muscle_groups mg on mg.id = x.primary_muscle_group_id
  left join public.equipment     eq on eq.id = x.equipment_id
 where x.id = e.id
   and e.kcal_per_min is null;

-- Conferência final: deve mostrar "sem_valor = 0".
select count(*) filter (where kcal_per_min is null)     as sem_valor,
       count(*) filter (where kcal_per_min is not null) as com_valor
  from public.exercises;
