# Roteiro de testes — Mini TMS

Para fazer **uma vez, no final**, com o sistema completo. Marque cada item conforme testar.

## 1. Preparar o Supabase

### 1.1 Scripts no SQL Editor (nesta ordem)

Cada um: **SQL Editor → New query →** colar o arquivo inteiro **→ Run**. Do 003 em diante dá para rodar de novo sem problema.

- [x] `supabase/001_schema.sql` — tabelas, RLS e view (já rodado no início)
- [x] ~~`002_dados_teste.sql`~~ (já rodado no início; o arquivo foi substituído pelo `002_empresa_inicial.sql`, que só serve para instalação nova)
- [ ] `supabase/003_cadastros.sql` — permissões por papel nos cadastros + CPF protegido (LGPD)
- [ ] `supabase/004_agenda.sql` — código automático do agendamento + permissões (portaria só muda status)
- [ ] `supabase/006_motorista.sql` — bucket privado `canhotos` + permissões do link do motorista
- [ ] `supabase/008_canhotos.sql` — regras da conferência + acesso às fotos + tempo real
- [ ] `supabase/009_indicadores.sql` — views de indicadores + usuário somente leitura `bi_leitura` (depois: definir a senha, ver `docs/ANALISES.md`)
- [ ] `supabase/010_limpar_dados_teste.sql` — **apaga os dados de teste** que o 002 antigo criou (descomente e preencha o nome real da empresa antes de rodar)

- [ ] `supabase/011_historico_doca.sql` — o histórico do pátio também registra troca de doca

- [ ] `supabase/012_configuracoes.sql` — configurações da empresa e o **não compareceu automático** (liga a extensão `pg_cron`; se der erro de permissão, ative em **Database → Extensions → pg_cron** e rode de novo)

(Os números 005 e 007 eram dados de teste e foram removidos.)

Depois disso o banco fica **vazio**: cadastre pelo sistema as docas, transportadoras, veículos e motoristas reais (**Cadastros**) antes de testar a Agenda.

### 1.2 Edge Function `motorista`

1. **Edge Functions → Deploy a new function → Via Editor**, nome **`motorista`**.
2. Colar o conteúdo de `supabase/functions/motorista/index.ts` → **Deploy**.
3. Nos detalhes da função, **desligar "Verify JWT"** (obrigatório: o motorista não tem login).

### 1.2b Edge Function `usuarios`

1. **Edge Functions → Deploy a new function → Via Editor**, nome **`usuarios`**.
2. Colar `supabase/functions/usuarios/index.ts` → **Deploy**.
3. **Deixar "Verify JWT" LIGADO** (é o contrário da `motorista`: aqui quem chama é o admin logado).

### 1.2c Endereços permitidos no login

**Authentication → URL Configuration**:
- **Site URL**: `http://localhost:5173` (depois da Vercel, troque pelo endereço do site)
- **Redirect URLs**: adicione `http://localhost:5173/**` (e depois o da Vercel, ex.: `https://tms-log.vercel.app/**`)

Sem isso, o link de convite abre a página errada.

### 1.3 Usuários (para testar permissões)

Pelo próprio sistema: **Cadastros → Usuários → Convidar** os colegas reais (portaria, expedição, consulta). Para testar sozinho, convide e-mails seus e abra cada link numa **janela anônima** do navegador.

### 1.4 Isolamento entre empresas (temporário — apague no fim)

O HANDOFF pede para confirmar que uma empresa não vê a outra. Crie em **Authentication → Users → Add user** o usuário `outra@teste.com` e rode:

```sql
with b as (insert into empresas (nome) values ('Empresa B (teste)') returning id)
insert into perfis (user_id, empresa_id, nome, papel)
select u.id, b.id, 'Usuário B', 'admin' from auth.users u, b where u.email = 'outra@teste.com';
```

Terminado o teste, apague tudo dela:

```sql
delete from perfis where empresa_id = (select id from empresas where nome = 'Empresa B (teste)');
delete from empresas where nome = 'Empresa B (teste)';
-- e apague o usuário outra@teste.com em Authentication > Users
```

## 2. Rodar o site

- Na pasta `C:\Projetos_Flutter\tms`: `npm run dev` → http://localhost:5173
- Para testar no celular: `npm run preview` → abrir no celular o endereço `http://192.168.x.x:4173` que aparecer

## 3. Testes por tela

### Login e empresas
- [ ] Entrar com o admin → aparece o nome da sua empresa no topo
- [ ] Entrar com `outra@teste.com` → **não vê nada** da sua empresa (painel, agenda, cadastros, canhotos vazios)

### Cadastros
- [ ] Criar, editar, desativar e reativar em cada aba (Transportadoras, Motoristas, Veículos, Docas)
- [ ] Placa repetida → "Já existe um veículo com essa placa"
- [ ] CPF/CNPJ inválido → recusado antes de salvar
- [ ] Lista de motoristas mostra CPF mascarado (`***.456.789-**`); ao editar (admin) aparece completo
- [ ] Com `portaria@` ou `consulta@`: cadastros só para visualizar (sem botões)

### Usuários (Cadastros → Usuários, só admin)
- [ ] Convidar → aparece o link → "Copiar mensagem"
- [ ] Abrir o link numa janela anônima → tela "Definir senha" → salvar → entra no sistema com o papel certo
- [ ] Abrir o mesmo link de novo → não funciona (uso único)
- [ ] "Link de nova senha" → define outra senha e entra
- [ ] Trocar o papel de alguém → na próxima vez que ele recarregar, o menu/botões mudam
- [ ] Desativar → a pessoa não consegue mais entrar; Reativar → volta a entrar
- [ ] Na sua própria linha não há botões (não dá para se desativar)
- [ ] E-mail já cadastrado → "Este e-mail já tem cadastro no sistema"
- [ ] Com `expedicao@`: a aba Usuários não aparece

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
- [ ] Trocar a doca no cartão (admin/expedição) até "Na doca"; doca com veículo encostado aparece "(ocupada)" e pede confirmação
- [ ] "Avançar → Na doca" sem doca escolhida → pede para escolher a doca
- [ ] Com `portaria@`: a doca aparece só como texto (sem trocar)
- [ ] Veículo agendado para ontem que ainda está no pátio aparece no Painel (com a data no cartão)
- [ ] `select * from eventos_patio order by ocorrido_em desc limit 5;` mostra "Troca de doca: Doca 1 → Doca 2"

### App do motorista (link `/m/...`)
> Os testes de **canhoto** (aqui e na seção Canhotos) precisam de **notas fiscais** ligadas ao agendamento. Sem dados de teste, elas só existem depois da importação do Datasul (passo 10). Até lá, teste só a parte de status.

- [ ] Agenda → abrir um agendamento → Ver QR → "Gerar link do motorista" → abrir o link → mostra empresa, placa, status e QR
- [ ] Avançar o status no Painel → em até 30 s o celular mostra "Aguarde ser chamado" / "Siga para a Doca 1"
- [ ] Enviar canhoto de uma nota (foto + nome) → "Enviado ✓"; a foto aparece em **Storage → canhotos**
- [ ] **Sem internet**: F12 → Network → "Offline" → enviar outro canhoto → "Aguardando envio" → voltar "No throttling" → envia sozinho
- [ ] Link inventado (`/m/123`) → "Link inválido ou vencido"
- [ ] Formulário do canhoto mostra o aviso 🔒 antes do "Enviar"; "Política de privacidade" abre `/privacidade` em outra aba, **sem pedir login**, e a foto já tirada continua no formulário
- [ ] Rodapé do app tem o link "Privacidade"
- [ ] Com `VITE_CONTATO_PRIVACIDADE` no `.env` (e na Vercel), a página mostra o e-mail; sem ela, manda falar com a expedição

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
- [ ] O prazo do canhoto já abre com o valor das Configurações; a nota da pontualidade mostra a tolerância configurada

### Configurações (Cadastros → Configurações, só admin)
- [ ] Mudar o intervalo da grade para 60 min e o horário para 07h–18h → a Agenda mostra só essas linhas, de hora em hora
- [ ] Com intervalo de 60 min, agendar 10:00 e 10:30 na mesma doca → aviso amarelo de doca ocupada
- [ ] Hora final menor que a inicial → recusa ao salvar
- [ ] Mudar a tolerância para 5 min → Portaria mostra "Atrasado" para quem chega 6 min depois
- [ ] Com `expedicao@`: a aba Configurações não aparece; pelo SQL, `update configuracoes_empresa ...` com esse usuário não altera nada
- [ ] Painel: agendamento de hoje sem check-in, passado o "alerta de atraso" → selo vermelho "⚠ Atrasado N min — sem check-in" e o contador "Atrasados" sobe
- [ ] Painel: veículo esperando mais que o "limite de espera" → selo "⚠ Esperando há mais de X min"
- [ ] **Não compareceu automático**: crie um agendamento para algumas horas atrás (mais que o tempo configurado), espere até 5 min → status vira "Não compareceu". Conferir o agendador: `select * from cron.job;` mostra o job `nao-compareceu`
- [ ] Desligar a caixa do "não compareceu automático" → o agendamento antigo continua "Agendado"

### Acesso de leitura para análises (`docs/ANALISES.md`) — opcional
- [ ] Rodar o exemplo Streamlit com `bi_leitura.REF` pelo Session pooler
- [ ] Os números batem com a tela Indicadores
- [ ] Tentar `select * from public.agendamentos` com esse usuário → **permissão negada**

## 4. Simular um dia (HANDOFF)

- [ ] Criar 5 agendamentos → check-in → doca → carga → saída de cada um
- [ ] Conferir os tempos: `select * from vw_tempos_patio order by dia desc;`
