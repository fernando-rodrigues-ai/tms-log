-- =============================================================
-- 004 - Agenda de docas: código automático + permissões por papel
-- Rodar no SQL Editor DEPOIS do 003. Pode rodar de novo sem erro.
-- =============================================================

-- ---------- Código curto do agendamento (vai no QR) ----------
-- 6 caracteres sem os confusos (0/O, 1/I). Ex.: K7MP3X
create or replace function gerar_codigo_agendamento() returns trigger
language plpgsql set search_path = public as $$
declare
  alfabeto constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  novo text;
begin
  if new.codigo is not null and new.codigo <> '' then return new; end if;
  loop
    novo := '';
    for i in 1..6 loop
      novo := novo || substr(alfabeto, 1 + floor(random() * length(alfabeto))::int, 1);
    end loop;
    exit when not exists (select 1 from agendamentos where empresa_id = new.empresa_id and codigo = novo);
  end loop;
  new.codigo := novo;
  return new;
end $$;

drop trigger if exists trg_codigo on agendamentos;
create trigger trg_codigo before insert on agendamentos
for each row execute function gerar_codigo_agendamento();

-- Quem criou (preenche sozinho).
alter table agendamentos alter column criado_por set default auth.uid();

-- ---------- RLS dos agendamentos ----------
-- Todos da empresa LEEM; admin/expedição CRIAM; admin/expedição/portaria ALTERAM
-- (o que a portaria pode alterar é limitado pelo trigger abaixo); ninguém APAGA.
drop policy if exists "mesma empresa" on agendamentos;
drop policy if exists "ler da empresa" on agendamentos;
drop policy if exists "criar admin expedicao" on agendamentos;
drop policy if exists "alterar equipe" on agendamentos;

create policy "ler da empresa" on agendamentos for select to authenticated
  using (empresa_id = minha_empresa());
create policy "criar admin expedicao" on agendamentos for insert to authenticated
  with check (empresa_id = minha_empresa() and meu_papel() in ('admin', 'expedicao'));
create policy "alterar equipe" on agendamentos for update to authenticated
  using (empresa_id = minha_empresa() and meu_papel() in ('admin', 'expedicao', 'portaria'))
  with check (empresa_id = minha_empresa() and meu_papel() in ('admin', 'expedicao', 'portaria'));

-- Portaria: só muda status (e os horários das etapas), e pode confirmar
-- motorista/veículo no check-in. Horário, doca, transportadora etc. não.
create or replace function proteger_agendamento() returns trigger
language plpgsql set search_path = public as $$
begin
  -- sem usuário = SQL Editor / Edge Function com service_role
  if auth.uid() is null or meu_papel() in ('admin', 'expedicao') then
    return new;
  end if;
  if meu_papel() = 'portaria'
     and (new.empresa_id, new.codigo, new.transportadora_id, new.doca_id, new.tipo,
          new.previsto_para, new.observacao, new.criado_por, new.criado_em)
         is not distinct from
         (old.empresa_id, old.codigo, old.transportadora_id, old.doca_id, old.tipo,
          old.previsto_para, old.observacao, old.criado_por, old.criado_em) then
    return new;
  end if;
  raise exception 'Seu perfil não pode alterar esses dados do agendamento.'
    using errcode = '42501';
end $$;

drop trigger if exists trg_proteger on agendamentos;
create trigger trg_proteger before update on agendamentos
for each row execute function proteger_agendamento();
