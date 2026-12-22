-- =============================================================
-- 009 - Indicadores (site) + acesso somente leitura para análises (Streamlit, GoodData...)
-- Rodar no SQL Editor DEPOIS do 008. Pode rodar de novo sem erro.
-- =============================================================

-- ---------- Tempos do pátio (usada pelo site; respeita RLS) ----------
-- Mantém as colunas antigas na mesma ordem e acrescenta novas no fim.
-- "dia" passa a ser no fuso de São Paulo (antes era UTC: agendamentos à noite caíam no dia seguinte).
create or replace view vw_tempos_patio with (security_invoker = true) as
select
  a.empresa_id, a.id, a.codigo,
  (a.previsto_para at time zone 'America/Sao_Paulo')::date as dia,
  t.nome as transportadora, d.nome as doca, a.status,
  extract(epoch from (a.chegada_em - a.previsto_para)) / 60 as atraso_chegada_min,
  extract(epoch from (a.doca_em - a.chegada_em)) / 60 as espera_portaria_min,
  extract(epoch from (a.fim_carga_em - a.inicio_carga_em)) / 60 as tempo_carga_min,
  extract(epoch from (a.saida_em - a.chegada_em)) / 60 as tempo_total_min,
  -- novas
  a.transportadora_id, a.doca_id, a.tipo, a.previsto_para,
  a.chegada_em, a.doca_em, a.inicio_carga_em, a.fim_carga_em, a.saida_em,
  extract(epoch from (a.fim_carga_em - a.doca_em)) / 60 as tempo_doca_min
from agendamentos a
left join transportadoras t on t.id = a.transportadora_id
left join docas d on d.id = a.doca_id;

-- ---------- Canhotos (prazo de envio) ----------
-- dias_ate_envio: da saída do veículo (ou da emissão, se não tiver agendamento) até o envio da foto.
create or replace view vw_canhotos with (security_invoker = true) as
select
  n.empresa_id, n.id as nota_id, n.serie, n.numero, n.emitida_em, n.cliente_nome, n.cidade_uf,
  n.transportadora_id, t.nome as transportadora,
  a.codigo as agendamento, a.saida_em,
  coalesce(c.status, 'pendente') as status,
  c.enviado_em, c.conferido_em,
  coalesce(a.saida_em, n.emitida_em::timestamptz) as base_prazo,
  extract(epoch from (c.enviado_em - coalesce(a.saida_em, n.emitida_em::timestamptz))) / 86400 as dias_ate_envio
from notas_fiscais n
left join canhotos c on c.nota_id = n.id
left join agendamentos a on a.id = n.agendamento_id
left join transportadoras t on t.id = n.transportadora_id;

-- =============================================================
-- Análises externas (Streamlit, GoodData...): usuário de banco SOMENTE LEITURA,
-- preso a uma empresa. Detalhes e exemplo em docs/ANALISES.md
-- =============================================================
-- Essas ferramentas não usam o login do site, então o RLS (que depende do usuário
-- logado) não serve para elas. Por isso: schema separado "bi", com views que filtram pela
-- empresa ligada ao usuário de banco (tabela bi.acessos). Ele NÃO enxerga o schema public.

create schema if not exists bi;
revoke all on schema bi from public, anon, authenticated;

create table if not exists bi.acessos (
  usuario_banco text not null,
  empresa_id uuid not null references public.empresas(id),
  primary key (usuario_banco, empresa_id)
);
revoke all on bi.acessos from public, anon, authenticated;

create or replace view bi.tempos_patio as
select v.* from public.vw_tempos_patio v
where v.empresa_id in (select empresa_id from bi.acessos where usuario_banco = current_user);

create or replace view bi.canhotos as
select v.* from public.vw_canhotos v
where v.empresa_id in (select empresa_id from bi.acessos where usuario_banco = current_user);

-- As views acima rodam com os direitos do dono (postgres), por isso o filtro de empresa
-- está DENTRO delas. Atenção: elas leem as views do public com security_invoker,
-- que passa a usar o dono -> sem RLS -> o filtro por bi.acessos é a proteção.

-- Usuário de leitura (sem senha aqui: a senha você define à mão, fora do Git).
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'bi_leitura') then
    create role bi_leitura login noinherit;
  end if;
end $$;
alter role bi_leitura set default_transaction_read_only = on;
alter role bi_leitura set statement_timeout = '60s';

grant usage on schema bi to bi_leitura;
grant select on bi.tempos_patio, bi.canhotos to bi_leitura;

-- Libera para esse usuário a(s) empresa(s) já cadastrada(s) (hoje: só a sua).
-- Quando o sistema tiver mais de uma empresa, crie um usuário por empresa (docs/ANALISES.md).
insert into bi.acessos (usuario_banco, empresa_id)
select 'bi_leitura', id from public.empresas
on conflict do nothing;

-- DEPOIS de rodar este arquivo, defina a senha (troque pelo valor real, NÃO salve no Git):
--   alter role bi_leitura password 'uma-senha-forte-aqui';
