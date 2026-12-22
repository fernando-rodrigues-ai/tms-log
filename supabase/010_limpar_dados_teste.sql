-- =============================================================
-- 010 - LIMPAR os dados de teste do banco (rodar UMA vez, antes de usar de verdade)
--
-- Apaga TODOS os registros operacionais: agendamentos, histórico do pátio,
-- notas, canhotos, links do motorista, motoristas, veículos, transportadoras e docas.
-- MANTÉM: a empresa, os usuários e os perfis (você continua entrando normalmente).
--
-- ATENÇÃO: não tem volta. Só rode enquanto o sistema ainda NÃO está em uso real.
-- Depois disso, a regra volta a ser: nada é apagado (cancelar/desativar).
-- =============================================================

begin;

delete from canhotos;
delete from links_canhoto;
delete from notas_fiscais;
delete from eventos_patio;
delete from agendamentos;
delete from motoristas;
delete from veiculos;
delete from transportadoras;
delete from docas;

-- Nome real da empresa (o CNPJ é opcional: descomente e preencha só com números)
update empresas set nome = 'Saquetto Industrial'
 -- , cnpj = '12345678000199'
 where nome = 'Empresa Teste';

commit;

-- Fotos de canhoto enviadas nos testes (se houver): apagar pelo painel,
-- em Storage > canhotos > selecionar as pastas > Delete.
-- (o Supabase não deixa apagar arquivos do Storage por SQL)

-- Conferência: tudo deve vir 0
select
  (select count(*) from agendamentos)    as agendamentos,
  (select count(*) from notas_fiscais)   as notas,
  (select count(*) from motoristas)      as motoristas,
  (select count(*) from veiculos)        as veiculos,
  (select count(*) from transportadoras) as transportadoras,
  (select count(*) from docas)           as docas;
