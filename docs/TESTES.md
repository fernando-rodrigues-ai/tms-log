# Roteiro de testes — Mini TMS

Para fazer **uma vez, no final**, com o sistema completo. Marque cada item conforme testar.

## 1. Preparar o Supabase

### 1.1 Scripts no SQL Editor (nesta ordem)

Cada um: **SQL Editor → New query →** colar o arquivo inteiro **→ Run**. Do 003 em diante dá para rodar de novo sem problema.

- [ ] `supabase/001_schema.sql` — tabelas, RLS e view (já rodado no início)
- [ ] `supabase/002_dados_teste.sql` — empresa, seu usuário admin e 2 agendamentos (já rodado)
- [ ] `supabase/003_cadastros.sql` — permissões por papel nos cadastros + CPF protegido (LGPD)
- [ ] `supabase/004_agenda.sql` — código automático do agendamento + permissões (portaria só muda status)
- [ ] `supabase/005_dados_teste_motoristas.sql` — 5 motoristas e 2 veículos de teste
- [ ] `supabase/006_motorista.sql` — bucket privado `canhotos` + permissões do link do motorista
- [ ] `supabase/007_dados_teste_notas.sql` — 4 notas de teste + **mostra os links do motorista** (anote)
- [ ] `supabase/008_canhotos.sql` — regras da conferência + acesso às fotos + tempo real
- [ ] `supabase/009_indicadores.sql` — views de indicadores + usuário somente leitura `bi_leitura` (depois: definir a senha, ver `docs/ANALISES.md`)

### 1.2 Edge Function `motorista`

1. **Edge Functions → Deploy a new function → Via Editor**, nome **`motorista`**.
2. Colar o conteúdo de `supabase/functions/motorista/index.ts` → **Deploy**.
3. Nos detalhes da função, **desligar "Verify JWT"** (obrigatório: o motorista não tem login).

### 1.3 Usuários de teste (para testar permissões)

Em **Authentication → Users → Add user**, crie 3 usuários (ex.: `portaria@teste.com`, `expedicao@teste.com`, `consulta@teste.com`) e rode:

```sql
insert into perfis (user_id, empresa_id, nome, papel)
select id, '00000000-0000-0000-0000-000000000001', split_part(email, '@', 1),
       split_part(email, '@', 1)::papel_usuario
from auth.users
where email in ('portaria@teste.com', 'expedicao@teste.com', 'consulta@teste.com')
on conflict (user_id) do nothing;
```

### 1.4 Segunda empresa (isolamento entre empresas)

Crie o usuário `outra@teste.com` e rode:

```sql
insert into empresas (id, nome) values ('00000000-0000-0000-0000-000000000002', 'Empresa B')
on conflict do nothing;
insert into perfis (user_id, empresa_id, nome, papel)
select id, '00000000-0000-0000-0000-000000000002', 'Usuário B', 'admin'
from auth.users where email = 'outra@teste.com'
on conflict (user_id) do nothing;
```

## 2. Rodar o site

- Na pasta `C:\Projetos_Flutter\tms`: `npm run dev` → http://localhost:5173
- Para testar no celular: `npm run preview` → abrir no celular o endereço `http://192.168.x.x:4173` que aparecer

## 3. Testes por tela

### Login e empresas
- [ ] Entrar com o admin → aparece "Empresa Teste" no topo
- [ ] Entrar com `outra@teste.com` → **não vê nada** da Empresa Teste (painel, agenda, cadastros, canhotos vazios)

### Cadastros
- [ ] Criar, editar, desativar e reativar em cada aba (Transportadoras, Motoristas, Veículos, Docas)
- [ ] Placa repetida → "Já existe um veículo com essa placa"
- [ ] CPF/CNPJ inválido → recusado antes de salvar
- [ ] Lista de motoristas mostra CPF mascarado (`***.456.789-**`); ao editar (admin) aparece completo
- [ ] Com `portaria@` ou `consulta@`: cadastros só para visualizar (sem botões)

### Agenda de docas
- [ ] Clicar num horário vazio → formulário já com hora e doca
- [ ] Escolher transportadora → veículo/motorista só dela
- [ ] Salvar → aparece QR com código de 6 letras
- [ ] Mesmo horário e doca de outro → faixa amarela "Doca já agendada..."
- [ ] Cancelar agendamento → some da grade; volta marcando "Mostrar cancelados"
- [ ] "Gerar link do motorista" → link entra no "Copiar mensagem (WhatsApp)"
- [ ] Com `portaria@`: não consegue criar nem editar

### Portaria (check-in)
- [ ] Digitar o código ou a placa (com ou sem traço) → abre a confirmação
- [ ] Mostra atrasado / adiantado / no horário
- [ ] "Fazer check-in" → tela verde → volta sozinha em 8 s
- [ ] Buscar de novo a mesma placa → "já está com status Na portaria"
- [ ] Com `expedicao@`: não aparece o botão de check-in

### Painel do pátio
- [ ] Veículo do check-in aparece em "Na portaria" sem recarregar a página (tempo real)
- [ ] Avançar até "Liberado"; botão "← Voltar" desfaz uma etapa (pede confirmação)
- [ ] Contadores do topo batem com os cartões

### App do motorista (link `/m/...`)
- [ ] Abrir o link do 007 → mostra empresa, placa, status e QR
- [ ] Avançar o status no Painel → em até 30 s o celular mostra "Aguarde ser chamado" / "Siga para a Doca 1"
- [ ] Enviar canhoto de uma nota (foto + nome) → "Enviado ✓"; a foto aparece em **Storage → canhotos**
- [ ] **Sem internet**: F12 → Network → "Offline" → enviar outro canhoto → "Aguardando envio" → voltar "No throttling" → envia sozinho
- [ ] Link inventado (`/m/123`) → "Link inválido ou vencido"

### Canhotos (conferência)
- [ ] Filtro "Para conferir" mostra o canhoto enviado pelo motorista (sem recarregar)
- [ ] Foto abre, gira e amplia
- [ ] "✓ Conferir" → vai para "Conferidos" e pula para a próxima
- [ ] "Recusar" sem motivo → pede motivo; com motivo → "Recusados"
- [ ] No celular do motorista, a nota recusada mostra o motivo e permite enviar de novo
- [ ] Nota "Pendente" (sem foto) não tem botão de conferir
- [ ] Com `portaria@`: não vê a foto; com `consulta@`: vê a foto mas não confere

### Indicadores
- [ ] Depois de simular o dia (item 4): os cartões mostram atendidos, pontualidade, espera, tempo total, tempo de doca e de carga
- [ ] Gráfico "Veículos atendidos por dia": passar o mouse mostra o dia, atendidos, agendados e espera; "Ver tabela" mostra os mesmos números
- [ ] Filtro de transportadora muda cartões, gráfico e tabelas
- [ ] "Prazo do canhoto" muda o % de canhotos no prazo
- [ ] Olhar a tela com 7 e com 90 dias: datas do eixo sem sobreposição

### Acesso de leitura para análises (`docs/ANALISES.md`) — opcional
- [ ] Rodar o exemplo Streamlit com `bi_leitura.REF` pelo Session pooler
- [ ] Os números batem com a tela Indicadores
- [ ] Tentar `select * from public.agendamentos` com esse usuário → **permissão negada**

## 4. Simular um dia (HANDOFF)

- [ ] Criar 5 agendamentos → check-in → doca → carga → saída de cada um
- [ ] Conferir os tempos: `select * from vw_tempos_patio order by dia desc;`
