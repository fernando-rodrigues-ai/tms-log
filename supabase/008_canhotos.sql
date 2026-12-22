-- =============================================================
-- 008 - Conferência de canhotos: permissões, regras e acesso às fotos
-- Rodar no SQL Editor DEPOIS do 007. Pode rodar de novo sem erro.
-- =============================================================

-- ---------- Tabelas que o site só LÊ ----------
-- notas_fiscais: gravadas pela importação do Datasul (service_role).
-- eventos_patio: gravadas pelo trigger do agendamento.
-- canhotos: gravados pela Edge Function "motorista"; o site só confere/recusa (UPDATE).
do $$
declare t text;
begin
  foreach t in array array['notas_fiscais', 'eventos_patio', 'canhotos'] loop
    execute format('drop policy if exists "mesma empresa" on %I', t);
    execute format('drop policy if exists "ler da empresa" on %I', t);
    execute format(
      'create policy "ler da empresa" on %I for select to authenticated
         using (empresa_id = minha_empresa())', t);
  end loop;
end $$;

drop policy if exists "conferir admin expedicao" on canhotos;
create policy "conferir admin expedicao" on canhotos for update to authenticated
  using (empresa_id = minha_empresa() and meu_papel() in ('admin', 'expedicao'))
  with check (empresa_id = minha_empresa() and meu_papel() in ('admin', 'expedicao'));

-- ---------- Regras da conferência (valem mesmo se alguém chamar a API direto) ----------
-- Pelo site só muda: status (conferido/recusado) e motivo da recusa.
-- "Conferido" exige foto; "Recusado" exige motivo. Quem/quando é preenchido sozinho.
create or replace function proteger_canhoto() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;  -- Edge Function / SQL Editor

  if (new.empresa_id, new.nota_id, new.foto_path, new.recebedor_nome, new.entregue_em,
      new.latitude, new.longitude, new.enviado_em)
     is distinct from
     (old.empresa_id, old.nota_id, old.foto_path, old.recebedor_nome, old.entregue_em,
      old.latitude, old.longitude, old.enviado_em) then
    raise exception 'Só é possível conferir ou recusar o canhoto.' using errcode = '42501';
  end if;

  if new.status is distinct from old.status then
    if new.status = 'conferido' then
      if new.foto_path is null then
        raise exception 'Canhoto sem foto não pode ser conferido.' using errcode = '23514';
      end if;
      new.motivo_recusa := null;
    elsif new.status = 'recusado' then
      if coalesce(btrim(new.motivo_recusa), '') = '' then
        raise exception 'Informe o motivo da recusa.' using errcode = '23514';
      end if;
    else
      raise exception 'Pelo sistema só é possível conferir ou recusar.' using errcode = '42501';
    end if;
    new.conferido_por := auth.uid();
    new.conferido_em := now();
  else
    -- sem mudar status, não mexe em quem/quando conferiu
    new.conferido_por := old.conferido_por;
    new.conferido_em := old.conferido_em;
  end if;
  return new;
end $$;

drop trigger if exists trg_proteger_canhoto on canhotos;
create trigger trg_proteger_canhoto before update on canhotos
for each row execute function proteger_canhoto();

-- ---------- Fotos (Storage) ----------
-- Caminho: {empresa_id}/{nota_id}/{arquivo}. Ver a foto: equipe da empresa, menos a portaria
-- (LGPD: só quem precisa). Ninguém grava/apaga pelo site: só a Edge Function.
drop policy if exists "canhotos ver da empresa" on storage.objects;
create policy "canhotos ver da empresa" on storage.objects for select to authenticated
  using (
    bucket_id = 'canhotos'
    and (storage.foldername(name))[1] = minha_empresa()::text
    and meu_papel() in ('admin', 'expedicao', 'consulta')
  );

-- ---------- Tempo real: a lista atualiza quando o motorista envia ----------
do $$
begin
  if not exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'canhotos') then
    alter publication supabase_realtime add table canhotos;
  end if;
end $$;
