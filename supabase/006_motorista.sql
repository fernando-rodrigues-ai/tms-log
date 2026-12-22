-- =============================================================
-- 006 - Link do motorista + bucket de canhotos
-- Rodar no SQL Editor DEPOIS do 005. Pode rodar de novo sem erro.
-- =============================================================

-- Bucket PRIVADO para as fotos (se já criou pelo painel, só ajusta os limites).
insert into storage.buckets (id, name, public) values ('canhotos', 'canhotos', false)
on conflict (id) do nothing;
update storage.buckets
   set public = false,
       file_size_limit = 8388608,  -- 8 MB
       allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
 where id = 'canhotos';

-- Links do motorista: a empresa LÊ; só admin/expedição CRIAM; ninguém altera/apaga pelo site.
-- (o motorista não acessa esta tabela: quem valida o token é a Edge Function "motorista")
drop policy if exists "mesma empresa" on links_canhoto;
drop policy if exists "ler da empresa" on links_canhoto;
drop policy if exists "criar admin expedicao" on links_canhoto;

create policy "ler da empresa" on links_canhoto for select to authenticated
  using (empresa_id = minha_empresa());
create policy "criar admin expedicao" on links_canhoto for insert to authenticated
  with check (empresa_id = minha_empresa() and meu_papel() in ('admin', 'expedicao'));

create index if not exists links_canhoto_agendamento on links_canhoto (agendamento_id);
