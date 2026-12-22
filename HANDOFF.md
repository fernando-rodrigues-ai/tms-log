# HANDOFF — Mini TMS (Pátio/Carregamento + Canhoto Digital)

Dono: Fernando (RodriguesTech). Responder em português do Brasil, direto e passo a passo.

## Objetivo
Resolver duas dores da operação: **fila/atraso na portaria e carregamento** e **comprovante de entrega (canhoto)**.
Uso interno primeiro; depois vira produto (por isso multiempresa desde o início).
Frota própria e transportadoras terceiras. ERP: TOTVS Datasul (notas e pedidos, somente leitura).

## Stack
- React + TypeScript + Tailwind (Vite), web responsiva + PWA para o motorista.
- Supabase: Auth, Postgres com RLS, Storage (bucket privado `canhotos`), Realtime, Edge Functions.
- Indicadores: tela própria no sistema. Para análises externas (Streamlit; GoodData TOTVS se precisar), usuário de banco somente leitura `bi_leitura` nas views do schema `bi` (ver `docs/ANALISES.md`). A empresa não usa Power BI.
- Futuro: Capacitor para app Android (GPS em segundo plano), integração com rastreadores.

## Arquivos deste pacote
- `supabase/001_schema.sql` — tabelas, enums, trigger de status, RLS e view de indicadores.
- `docs/TELAS.md` — telas, cores de status e regras de negócio.
- `supabase/002_empresa_inicial.sql` — empresa e primeiro administrador (instalação nova). Os demais scripts (003 a 010) e a ordem estão em `docs/TESTES.md`. Não há mais dados de teste: tudo é cadastrado pelo sistema.
- `web/` — projeto React + TS + Tailwind já com login, menu e Painel do pátio (passos 1 a 3 feitos + painel).
- `2_rodar_web.bat` — instala e roda o site em http://localhost:5173.

## Regras obrigatórias
1. Nunca colocar chaves (service_role, senhas, tokens do Datasul) no código do front ou no Git. Usar `.env` (no .gitignore) e Edge Functions.
2. Toda consulta respeita `empresa_id` via RLS. Não desligar RLS para "facilitar".
3. Datasul: somente leitura, por Edge Function ou script agendado; nunca gravar no ERP.
4. Dados pessoais (CPF, foto do canhoto, localização): acesso só a quem precisa; política de privacidade antes de usar com terceiros.
5. Não apagar registros: cancelar muda o status.
6. Antes de mudanças grandes, explicar o que vai alterar e quais arquivos.

## Ordem de execução
1. Criar projeto Vite React TS + Tailwind; estrutura `src/{pages,components,lib,hooks}`.
2. Criar projeto no Supabase, rodar `001_schema.sql`, criar bucket privado `canhotos`.
3. Login + carregar perfil/empresa do usuário.
4. Cadastros (transportadoras, motoristas, veículos, docas).
5. Agenda de docas + criação de agendamento com código/QR.
6. Painel do pátio em kanban com Realtime e avanço de status.
7. Tela da portaria (check-in por QR ou placa).
8. PWA do motorista: status + envio de canhoto (Edge Function valida o token do link e faz o upload).
9. Tela de conferência de canhotos.
10. Importação de notas do Datasul (Edge Function ou script Python agendado) — confirmar endpoints na documentação TOTVS antes.
11. Indicadores (tela no sistema) + acesso somente leitura para análises externas.

## Como testar cada etapa
- `npm run build` e `npm run lint` sem erros.
- Testar com 2 empresas de teste: usuário da empresa A não pode ver nada da B.
- Simular um dia: 5 agendamentos, check-in, doca, carga, saída; conferir tempos na `vw_tempos_patio`.
- Canhoto: enviar sem internet (modo avião) e confirmar o envio quando voltar.

## Prompt para começar no Antigravity
> Leia o HANDOFF.md, o docs/TELAS.md e o supabase/001_schema.sql antes de criar qualquer arquivo.
> Siga as regras obrigatórias e a ordem de execução. Comece pelos passos 1 a 3.
> Diga quais arquivos vai criar, não coloque chaves no código e, no fim, rode `npm run build` e `npm run lint`.
> Me diga exatamente o que preciso fazer manualmente no painel do Supabase.
