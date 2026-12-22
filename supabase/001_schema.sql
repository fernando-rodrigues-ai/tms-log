-- =============================================================
-- Mini TMS - Fase 1: Pátio/Carregamento + Canhoto Digital
-- Supabase (PostgreSQL). Rodar no SQL Editor do projeto.
-- Multiempresa desde o início: toda tabela tem empresa_id + RLS.
-- =============================================================

create extension if not exists pgcrypto;

-- ---------- Empresas e usuários ----------
create table empresas (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  cnpj text unique,
  criado_em timestamptz not null default now()
);

create type papel_usuario as enum ('admin', 'expedicao', 'portaria', 'consulta');

-- Liga o usuário do Supabase Auth a uma empresa.
create table perfis (
  user_id uuid primary key references auth.users(id) on delete cascade,
  empresa_id uuid not null references empresas(id),
  nome text not null,
  papel papel_usuario not null default 'consulta',
  ativo boolean not null default true
);

-- Empresa do usuário logado (usada nas regras de RLS).
create or replace function minha_empresa() returns uuid
language sql stable security definer set search_path = public as $$
  select empresa_id from perfis where user_id = auth.uid() and ativo
$$;

-- ---------- Cadastros ----------
create table transportadoras (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id),
  nome text not null,
  cnpj text,
  frota_propria boolean not null default false, -- true = frota da própria empresa
  ativo boolean not null default true,
  unique (empresa_id, cnpj)
);

create table motoristas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id),
  transportadora_id uuid references transportadoras(id),
  nome text not null,
  cpf text,          -- dado pessoal: acesso restrito (LGPD)
  telefone text,
  ativo boolean not null default true,
  unique (empresa_id, cpf)
);

create table veiculos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id),
  transportadora_id uuid references transportadoras(id),
  placa text not null,
  tipo text,         -- truck, carreta, VUC...
  unique (empresa_id, placa)
);

create table docas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id),
  nome text not null,           -- "Doca 1"
  ativa boolean not null default true,
  unique (empresa_id, nome)
);

-- ---------- Pátio: agendamento e fluxo ----------
create type status_patio as enum (
  'agendado',      -- horário marcado pela expedição
  'na_portaria',   -- motorista fez check-in
  'aguardando',    -- liberado para o pátio, esperando doca
  'na_doca',       -- encostou na doca
  'carregando',
  'carregado',     -- aguardando documentos
  'liberado',      -- saiu da empresa
  'cancelado',
  'nao_compareceu'
);

create table agendamentos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id),
  codigo text not null,                         -- curto, vai no QR Code
  transportadora_id uuid references transportadoras(id),
  motorista_id uuid references motoristas(id),
  veiculo_id uuid references veiculos(id),
  doca_id uuid references docas(id),
  tipo text not null default 'carregamento' check (tipo in ('carregamento','descarga')),
  previsto_para timestamptz not null,
  status status_patio not null default 'agendado',
  -- carimbos de tempo de cada etapa (base dos indicadores)
  chegada_em timestamptz,
  doca_em timestamptz,
  inicio_carga_em timestamptz,
  fim_carga_em timestamptz,
  saida_em timestamptz,
  observacao text,
  criado_por uuid references auth.users(id),
  criado_em timestamptz not null default now(),
  unique (empresa_id, codigo)
);
create index on agendamentos (empresa_id, previsto_para);
create index on agendamentos (empresa_id, status);

-- Histórico de toda mudança de status (auditoria e tempo por etapa).
create table eventos_patio (
  id bigserial primary key,
  empresa_id uuid not null references empresas(id),
  agendamento_id uuid not null references agendamentos(id) on delete cascade,
  status status_patio not null,
  doca_id uuid references docas(id),
  ocorrido_em timestamptz not null default now(),
  usuario_id uuid references auth.users(id),
  observacao text
);
create index on eventos_patio (agendamento_id, ocorrido_em);

-- Ao mudar o status: ANTES de salvar preenche o horário da etapa;
-- DEPOIS de salvar grava o histórico (o agendamento já existe).
create or replace function registrar_status() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    case new.status
      when 'na_portaria' then new.chegada_em := coalesce(new.chegada_em, now());
      when 'na_doca'     then new.doca_em := coalesce(new.doca_em, now());
      when 'carregando'  then new.inicio_carga_em := coalesce(new.inicio_carga_em, now());
      when 'carregado'   then new.fim_carga_em := coalesce(new.fim_carga_em, now());
      when 'liberado'    then new.saida_em := coalesce(new.saida_em, now());
      else null;
    end case;
  end if;
  return new;
end $$;

create or replace function gravar_evento_patio() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into eventos_patio (empresa_id, agendamento_id, status, doca_id, usuario_id)
    values (new.empresa_id, new.id, new.status, new.doca_id, auth.uid());
  end if;
  return null;
end $$;

create trigger trg_status before insert or update on agendamentos
for each row execute function registrar_status();

create trigger trg_evento after insert or update on agendamentos
for each row execute function gravar_evento_patio();

-- ---------- Notas fiscais (espelho do Datasul) e canhotos ----------
create table notas_fiscais (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id),
  chave_nfe char(44),
  serie text not null,
  numero text not null,
  emitida_em date,
  cliente_nome text,
  cidade_uf text,
  valor numeric(14,2),
  transportadora_id uuid references transportadoras(id),
  agendamento_id uuid references agendamentos(id),
  origem text not null default 'datasul',
  importado_em timestamptz not null default now(),
  unique (empresa_id, serie, numero)
);
create index on notas_fiscais (empresa_id, emitida_em);

create type status_canhoto as enum ('pendente', 'enviado', 'conferido', 'recusado');

create table canhotos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id),
  nota_id uuid not null references notas_fiscais(id) on delete cascade,
  status status_canhoto not null default 'pendente',
  foto_path text,                 -- caminho no bucket privado "canhotos"
  recebedor_nome text,
  entregue_em timestamptz,
  latitude numeric(9,6),
  longitude numeric(9,6),
  enviado_em timestamptz,
  conferido_por uuid references auth.users(id),
  conferido_em timestamptz,
  motivo_recusa text,
  unique (nota_id)
);

-- Link para motorista terceiro enviar canhoto sem login.
-- O token é validado por uma Edge Function (nunca expor a service key no app).
create table links_canhoto (
  token text primary key default encode(gen_random_bytes(18), 'hex'),
  empresa_id uuid not null references empresas(id),
  agendamento_id uuid not null references agendamentos(id) on delete cascade,
  expira_em timestamptz not null default now() + interval '15 days',
  usado_em timestamptz
);

-- ---------- RLS: cada empresa só vê os próprios dados ----------
do $$
declare t text;
begin
  foreach t in array array['transportadoras','motoristas','veiculos','docas',
    'agendamentos','eventos_patio','notas_fiscais','canhotos','links_canhoto'] loop
    execute format('alter table %I enable row level security', t);
    execute format(
      'create policy "mesma empresa" on %I for all to authenticated
         using (empresa_id = minha_empresa()) with check (empresa_id = minha_empresa())', t);
  end loop;
end $$;

alter table empresas enable row level security;
create policy "minha empresa" on empresas for select to authenticated using (id = minha_empresa());

alter table perfis enable row level security;
create policy "perfis da empresa" on perfis for select to authenticated using (empresa_id = minha_empresa());

-- ---------- Indicadores (versão atualizada em 009_indicadores.sql) ----------
create or replace view vw_tempos_patio with (security_invoker = true) as
select
  a.empresa_id, a.id, a.codigo, a.previsto_para::date as dia,
  t.nome as transportadora, d.nome as doca, a.status,
  extract(epoch from (a.chegada_em - a.previsto_para)) / 60 as atraso_chegada_min,
  extract(epoch from (a.doca_em - a.chegada_em)) / 60 as espera_portaria_min,
  extract(epoch from (a.fim_carga_em - a.inicio_carga_em)) / 60 as tempo_carga_min,
  extract(epoch from (a.saida_em - a.chegada_em)) / 60 as tempo_total_min
from agendamentos a
left join transportadoras t on t.id = a.transportadora_id
left join docas d on d.id = a.doca_id;

-- Storage: criar no painel o bucket PRIVADO "canhotos".
-- Caminho sugerido: {empresa_id}/{nota_id}/{timestamp}.jpg

-- Realtime: o painel do pátio atualiza sozinho quando um agendamento muda.
alter publication supabase_realtime add table agendamentos;
