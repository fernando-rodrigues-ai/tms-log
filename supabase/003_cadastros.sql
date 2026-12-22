-- =============================================================
-- 003 - Cadastros: permissões por papel + LGPD do CPF
-- Rodar no SQL Editor DEPOIS do 001 e do 002. Pode rodar de novo sem erro.
-- =============================================================

-- Papel do usuário logado (usado nas regras abaixo).
create or replace function meu_papel() returns papel_usuario
language sql stable security definer set search_path = public as $$
  select papel from perfis where user_id = auth.uid() and ativo
$$;

-- Veículos ganham "ativo", como os outros cadastros (nada é apagado).
alter table veiculos add column if not exists ativo boolean not null default true;

-- ---------- RLS dos cadastros ----------
-- Antes: qualquer usuário da empresa podia gravar.
-- Agora: todos da empresa LEEM; só admin e expedição INCLUEM/ALTERAM.
-- Sem regra de DELETE = ninguém apaga (desativar em vez de excluir).
do $$
declare t text;
begin
  foreach t in array array['transportadoras','motoristas','veiculos','docas'] loop
    execute format('drop policy if exists "mesma empresa" on %I', t);
    execute format('drop policy if exists "ler da empresa" on %I', t);
    execute format('drop policy if exists "incluir admin expedicao" on %I', t);
    execute format('drop policy if exists "alterar admin expedicao" on %I', t);

    execute format(
      'create policy "ler da empresa" on %I for select to authenticated
         using (empresa_id = minha_empresa())', t);
    execute format(
      'create policy "incluir admin expedicao" on %I for insert to authenticated
         with check (empresa_id = minha_empresa() and meu_papel() in (''admin'',''expedicao''))', t);
    execute format(
      'create policy "alterar admin expedicao" on %I for update to authenticated
         using (empresa_id = minha_empresa() and meu_papel() in (''admin'',''expedicao''))
         with check (empresa_id = minha_empresa() and meu_papel() in (''admin'',''expedicao''))', t);
  end loop;
end $$;

-- ---------- LGPD: CPF do motorista ----------
-- A lista mostra só o CPF mascarado (***.456.789-**).
alter table motoristas add column if not exists cpf_mascara text
  generated always as (
    case when cpf is null then null
         else '***.' || substr(cpf, 4, 3) || '.' || substr(cpf, 7, 3) || '-**' end
  ) stored;

-- O navegador não consegue mais ler a coluna cpf diretamente.
revoke select on motoristas from anon, authenticated;
grant select (id, empresa_id, transportadora_id, nome, cpf_mascara, telefone, ativo)
  on motoristas to authenticated;

-- CPF completo: só admin e expedição, um motorista por vez (tela de edição).
create or replace function cpf_motorista(p_id uuid) returns text
language sql stable security definer set search_path = public as $$
  select cpf from motoristas
  where id = p_id
    and empresa_id = minha_empresa()
    and meu_papel() in ('admin', 'expedicao')
$$;
revoke execute on function cpf_motorista(uuid) from public, anon;
grant execute on function cpf_motorista(uuid) to authenticated;
