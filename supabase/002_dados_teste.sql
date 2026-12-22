-- Dados de teste. Rode DEPOIS do 001 e DEPOIS de criar seu usuário em
-- Authentication > Users (Add user). Troque o e-mail abaixo pelo seu.
insert into empresas (id, nome) values ('00000000-0000-0000-0000-000000000001', 'Empresa Teste')
on conflict do nothing;

insert into perfis (user_id, empresa_id, nome, papel)
select id, '00000000-0000-0000-0000-000000000001', 'Fernando', 'admin'
from auth.users where email = 'SEU-EMAIL@exemplo.com'
on conflict (user_id) do nothing;

insert into transportadoras (empresa_id, nome, frota_propria) values
 ('00000000-0000-0000-0000-000000000001', 'Frota Própria', true),
 ('00000000-0000-0000-0000-000000000001', 'Transportadora Alfa', false);

insert into docas (empresa_id, nome) values
 ('00000000-0000-0000-0000-000000000001', 'Doca 1'),
 ('00000000-0000-0000-0000-000000000001', 'Doca 2');

insert into veiculos (empresa_id, placa, tipo) values
 ('00000000-0000-0000-0000-000000000001', 'ABC1D23', 'Truck'),
 ('00000000-0000-0000-0000-000000000001', 'XYZ9K87', 'Carreta');

-- 2 agendamentos para hoje (aparecem no Painel do pátio)
insert into agendamentos (empresa_id, codigo, previsto_para, veiculo_id, transportadora_id, doca_id)
select '00000000-0000-0000-0000-000000000001', c.codigo, date_trunc('day', now()) + c.hora,
  (select id from veiculos where placa = c.placa),
  (select id from transportadoras where nome = c.transp),
  (select id from docas where nome = 'Doca 1')
from (values ('A001', interval '8 hours', 'ABC1D23', 'Frota Própria'),
             ('A002', interval '14 hours', 'XYZ9K87', 'Transportadora Alfa')) as c(codigo, hora, placa, transp);
