-- =============================================================
-- 005 - Mais dados de teste: motoristas e veículos ligados às transportadoras
-- Rodar DEPOIS do 004. Pode rodar de novo sem duplicar.
-- CPFs abaixo são números de TESTE (válidos no cálculo, não são de pessoas reais).
-- =============================================================

-- Motoristas (3 da Frota Própria, 2 da Transportadora Alfa)
insert into motoristas (empresa_id, transportadora_id, nome, cpf, telefone)
select '00000000-0000-0000-0000-000000000001',
       (select id from transportadoras
         where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = m.transp),
       m.nome, m.cpf, m.telefone
from (values
  ('Frota Própria',       'João da Silva',     '52998224725', '11987654321'),
  ('Frota Própria',       'Carlos Pereira',    '11144477735', '11912345678'),
  ('Frota Própria',       'Ana Souza',         '12345678909', '11998765432'),
  ('Transportadora Alfa', 'Marcos Oliveira',   '98765432100', '21987650001'),
  ('Transportadora Alfa', 'Roberto Lima',      '39053344705', '21987650002')
) as m(transp, nome, cpf, telefone)
on conflict (empresa_id, cpf) do nothing;

-- Veículos de teste ligados à transportadora certa
insert into veiculos (empresa_id, placa, tipo) values
 ('00000000-0000-0000-0000-000000000001', 'QWE4R56', 'VUC'),
 ('00000000-0000-0000-0000-000000000001', 'BRA2E19', 'Truck')
on conflict (empresa_id, placa) do nothing;

update veiculos v set transportadora_id = t.id
from transportadoras t
where v.empresa_id = '00000000-0000-0000-0000-000000000001'
  and t.empresa_id = v.empresa_id
  and v.transportadora_id is null
  and t.nome = case v.placa
                 when 'ABC1D23' then 'Frota Própria'
                 when 'QWE4R56' then 'Frota Própria'
                 when 'XYZ9K87' then 'Transportadora Alfa'
                 when 'BRA2E19' then 'Transportadora Alfa'
               end;
