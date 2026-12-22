-- =============================================================
-- 007 - Dados de teste: notas fiscais nos agendamentos A001/A002 + links do motorista
-- Rodar DEPOIS do 006. Pode rodar de novo sem duplicar.
-- (as notas de verdade virão do Datasul no passo 10)
-- =============================================================

insert into notas_fiscais (empresa_id, serie, numero, emitida_em, cliente_nome, cidade_uf, valor,
                           transportadora_id, agendamento_id, origem)
select a.empresa_id, '1', n.numero, current_date, n.cliente, n.cidade, n.valor,
       a.transportadora_id, a.id, 'teste'
from (values
  ('A001', '10001', 'Mercado Bom Preço',      'Campinas/SP',  12500.00),
  ('A001', '10002', 'Atacadão do Vale',       'Jundiaí/SP',    8320.50),
  ('A002', '10003', 'Distribuidora Central',  'Sorocaba/SP',  21990.00),
  ('A002', '10004', 'Supermercado Família',   'Itu/SP',        4150.75)
) as n(codigo, numero, cliente, cidade, valor)
join agendamentos a
  on a.codigo = n.codigo and a.empresa_id = '00000000-0000-0000-0000-000000000001'
on conflict (empresa_id, serie, numero) do nothing;

-- Um link válido por agendamento de teste
insert into links_canhoto (empresa_id, agendamento_id)
select a.empresa_id, a.id
from agendamentos a
where a.empresa_id = '00000000-0000-0000-0000-000000000001'
  and a.codigo in ('A001', 'A002')
  and not exists (select 1 from links_canhoto l where l.agendamento_id = a.id and l.expira_em > now());

-- Mostra os links para abrir no navegador/celular
select a.codigo, 'http://localhost:5173/m/' || l.token as link, l.expira_em
from links_canhoto l
join agendamentos a on a.id = l.agendamento_id
where a.codigo in ('A001', 'A002')
order by a.codigo;
