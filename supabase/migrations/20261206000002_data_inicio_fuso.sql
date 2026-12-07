-- =====================================================================
-- 20261206000002_data_inicio_fuso.sql  |  Plataforma Personal Trainer
--
-- CORREÇÃO: a data de início padrão do aluno (students.start_date) usava o dia do servidor (UTC).
-- Entre 21h e meia-noite de Brasília, o servidor já está no dia seguinte, então o aluno cadastrado
-- nesse horário ficava com a data de início de AMANHÃ (e, por exemplo, não recebia o lembrete do
-- Feedback naquela noite). Agora o padrão é o dia de hoje no horário de Brasília.
-- Não altera alunos já cadastrados. Rode UMA vez no SQL Editor.
-- =====================================================================

alter table public.students
  alter column start_date set default ((now() at time zone 'America/Sao_Paulo')::date);
