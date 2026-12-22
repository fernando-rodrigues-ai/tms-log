-- =============================================================
-- 002 - Empresa e primeiro administrador (instalação nova)
-- Rodar DEPOIS do 001 e DEPOIS de criar o seu usuário em
-- Authentication > Users > Add user (com e-mail e senha).
-- Troque os valores marcados abaixo. Pode rodar de novo sem duplicar.
-- Os demais usuários são convidados pelo sistema (Cadastros > Usuários).
-- =============================================================

do $$
declare
  v_empresa  text := 'Saquetto Industrial';      -- nome que aparece no topo do sistema e no app do motorista
  v_cnpj     text := null;                       -- << opcional: só números, ex.: '12345678000199'
  v_email    text := 'SEU-EMAIL@exemplo.com';    -- << troque: o e-mail criado em Authentication
  v_nome     text := 'Administrador';            -- << troque: seu nome
  v_id       uuid;
  v_usuario  uuid;
begin
  select id into v_usuario from auth.users where lower(email) = lower(v_email);
  if v_usuario is null then
    raise exception 'Usuário % não encontrado. Crie em Authentication > Users antes.', v_email;
  end if;

  select id into v_id from empresas where nome = v_empresa;
  if v_id is null then
    insert into empresas (nome, cnpj) values (v_empresa, v_cnpj) returning id into v_id;
  end if;

  insert into perfis (user_id, empresa_id, nome, papel)
  values (v_usuario, v_id, v_nome, 'admin')
  on conflict (user_id) do nothing;

  raise notice 'Empresa % (id %) com administrador %', v_empresa, v_id, v_email;
end $$;
