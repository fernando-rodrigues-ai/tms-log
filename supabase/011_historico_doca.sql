-- =============================================================
-- 011 - Histórico também registra TROCA DE DOCA (não só mudança de status)
-- Rodar no SQL Editor DEPOIS do 010. Pode rodar de novo sem erro.
-- =============================================================

create or replace function gravar_evento_patio() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into eventos_patio (empresa_id, agendamento_id, status, doca_id, usuario_id)
    values (new.empresa_id, new.id, new.status, new.doca_id, auth.uid());
  elsif new.doca_id is distinct from old.doca_id then
    insert into eventos_patio (empresa_id, agendamento_id, status, doca_id, usuario_id, observacao)
    values (new.empresa_id, new.id, new.status, new.doca_id, auth.uid(),
            'Troca de doca: ' || coalesce((select nome from docas where id = old.doca_id), 'sem doca')
            || ' → ' || coalesce((select nome from docas where id = new.doca_id), 'sem doca'));
  end if;
  return null;
end $$;
