# Telas da Fase 1

Visual: limpo, cartões grandes, cores de status, funcionar bem em tablet na portaria.

| Status | Cor |
|---|---|
| agendado | cinza |
| na_portaria | azul |
| aguardando | amarelo (vermelho se espera > limite) |
| na_doca / carregando | roxo |
| carregado | verde-claro |
| liberado | verde |
| nao_compareceu / cancelado | vermelho |

## Web (escritório e portaria)

1. **Login** — e-mail e senha (Supabase Auth).
2. **Painel do pátio** (tela principal, atualiza em tempo real)
   - Colunas tipo kanban por status; cada cartão: placa, transportadora, doca, horário previsto, minutos na etapa atual.
   - Topo: contadores (no pátio, em doca, atrasados, liberados hoje).
   - Botão de avançar status no cartão (respeitando o papel do usuário).
3. **Agenda de docas** — grade dia × doca com os horários; criar/editar/cancelar agendamento; gerar QR Code/link.
4. **Portaria** (tablet) — ler QR ou digitar placa → confirmar motorista e veículo → "Fazer check-in".
5. **Canhotos** — lista de notas com filtro (pendente, enviado, conferido, recusado), foto ampliada, botões Conferir/Recusar com motivo.
6. **Cadastros** — transportadoras, motoristas, veículos, docas, usuários.
7. **Indicadores** — tempo médio de espera, tempo de doca, atraso por transportadora, % canhotos no prazo.

## PWA do motorista (celular, sem instalar)

1. Abre pelo link/QR do agendamento (sem login para terceiros; token com validade).
2. Mostra: empresa, horário, doca, status atual ("Aguarde ser chamado" / "Siga para a Doca 2").
3. **Enviar canhoto**: escolher a nota → câmera → foto → nome de quem recebeu → enviar.
   - Se não houver sinal, guarda no aparelho e envia quando conectar.
   - Pede permissão de localização só no envio (opcional).

## Regras de negócio

- Só a portaria faz check-in; só expedição/admin cria agendamento e muda doca.
- Agendamento sem check-in até X min após o horário → alerta; após Y min → "não compareceu" (X e Y configuráveis).
- Espera na portaria acima do limite → cartão vermelho.
- Canhoto só pode ser "conferido" se tiver foto.
- Nada é apagado: cancelar muda status; histórico fica em `eventos_patio`.
