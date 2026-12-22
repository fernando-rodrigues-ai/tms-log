-- =============================================================
-- 012 - Configurações por empresa + "não compareceu" automático
-- Rodar no SQL Editor DEPOIS do 011. Pode rodar de novo sem erro.
-- =============================================================

create table if not exists configuracoes_empresa (
  empresa_id uuid primary key references empresas(id),
  -- Pátio
  limite_espera_min      int not null default 60  check (limite_espera_min between 5 and 1440),   -- cartão vermelho em "Aguardando doca"
  alerta_atraso_min      int not null default 15  check (alerta_atraso_min between 0 and 600),    -- agendado sem check-in: alerta
  nao_compareceu_min     int          default 240 check (nao_compareceu_min is null or nao_compareceu_min between 15 and 2880), -- null = desligado
  tolerancia_pontual_min int not null default 15  check (tolerancia_pontual_min between 0 and 240), -- "no horário" nos indicadores/portaria
  -- Agenda
  grade_intervalo_min    int not null default 30  check (grade_intervalo_min in (15, 20, 30, 60)),
  grade_hora_inicio      int not null default 6   check (grade_hora_inicio between 0 and 23),
  grade_hora_fim         int not null default 22  check (grade_hora_fim between 1 and 24),
  -- Canhotos
  prazo_canhoto_dias     int not null default 5   check (prazo_canhoto_dias between 1 and 60),
  atualizado_em  timestamptz not null default now(),
  atualizado_por uuid references auth.users(id) default auth.uid(),
  check (grade_hora_fim > grade_hora_inicio),
  check (nao_compareceu_min is null or nao_compareceu_min > alerta_atraso_min)
);

-- Empresas que já existem ganham os valores padrão; empresas novas, pelo trigger.
insert into configuracoes_empresa (empresa_id) select id from empresas on conflict do nothing;

create or replace function criar_config_empresa() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into configuracoes_empresa (empresa_id) values (new.id) on conflict do nothing;
  return new;
end $$;
drop trigger if exists trg_config_empresa on empresas;
create trigger trg_config_empresa after insert on empresas
for each row execute function criar_config_empresa();

-- RLS: todos da empresa LEEM; só o admin ALTERA.
alter table configuracoes_empresa enable row level security;
drop policy if exists "ler da empresa" on configuracoes_empresa;
drop policy if exists "alterar admin" on configuracoes_empresa;
create policy "ler da empresa" on configuracoes_empresa for select to authenticated
  using (empresa_id = minha_empresa());
create policy "alterar admin" on configuracoes_empresa for update to authenticated
  using (empresa_id = minha_empresa() and meu_papel() = 'admin')
  with check (empresa_id = minha_empresa() and meu_papel() = 'admin');

create or replace function carimbar_config() returns trigger
language plpgsql set search_path = public as $$
begin
  new.atualizado_em := now();
  new.atualizado_por := auth.uid();
  new.empresa_id := old.empresa_id; -- não troca de empresa
  return new;
end $$;
drop trigger if exists trg_carimbar_config on configuracoes_empresa;
create trigger trg_carimbar_config before update on configuracoes_empresa
for each row execute function carimbar_config();

-- ---------- "Não compareceu" automático ----------
-- Agendado, sem check-in, X minutos depois do horário (X = nao_compareceu_min da empresa).
-- O histórico (eventos_patio) registra a mudança sem usuário = feita pelo sistema.
create or replace function marcar_nao_compareceu() returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  update agendamentos a
     set status = 'nao_compareceu'
    from configuracoes_empresa c
   where c.empresa_id = a.empresa_id
     and c.nao_compareceu_min is not null
     and a.status = 'agendado'
     and a.previsto_para + make_interval(mins => c.nao_compareceu_min) < now();
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function marcar_nao_compareceu() from public, anon, authenticated;

-- Roda a cada 5 minutos no próprio Supabase (extensão pg_cron).
create extension if not exists pg_cron;
select cron.unschedule(jobid) from cron.job where jobname = 'nao-compareceu';
select cron.schedule('nao-compareceu', '*/5 * * * *', 'select public.marcar_nao_compareceu()');

-- Conferir: select * from cron.job;  |  últimas execuções: select * from cron.job_run_details order by start_time desc limit 5;
