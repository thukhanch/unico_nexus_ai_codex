# workflows/ — Workflows n8n exportados

JSONs exportados do n8n. Fonte de verdade dos fluxos de automação.

## Workflows

| Arquivo | ID n8n | Tipo | Descrição |
|---------|--------|------|-----------|
| `01-agente-universal.json` | `htqNoPoseDc5Ccqa` | Principal | Recebe msg → buffer 7s → LLM Agent → responde (38 nodes) |
| `02-tool-consulta-disponibilidade.json` | `o84WkqYpckLnzrKo` | Sub-workflow (tool) | Consulta Google Calendar, retorna slots disponíveis |
| `03-tool-cria-agendamento.json` | `mE5rnAtFIog3dwLa` | Sub-workflow (tool) | Cria evento no Calendar + INSERT appointment |
| `04-tool-confirma-consulta.json` | `BpCpf9ODgVXeXy4z` | Sub-workflow (tool) | UPDATE status (confirmed/cancelled) |
| `05-tool-escalona-humano.json` | `uWQTrWJD7DC7b7NV` | Sub-workflow (tool) | Escala atendimento para humano (pedido explícito, reclamação, falha repetida) |
| `06-tool-calendar-slots-webhook.json` | `niVV1sYpGrmCcJeD` | Sub-workflow (tool) | Webhook para consulta de slots via API externa |
| `07-cron-lembrete-24h.json` | `bE7mo17qsNgIerj2` | Cron | Envia lembrete 24h antes da consulta |
| `08-cron-followup-pos-consulta.json` | `SxS56q2t0ae2eqMr` | Cron | Follow-up após a consulta |
| `09-cron-reativacao-30dias.json` | `o8h42uGsEzE9UexF` | Cron | Reativa clientes inativos há 30 dias |

## Fluxo Principal (01)

```
Webhook Telegram → Normalize → Valida → Tipo arquivo?
  → [áudio] Baixa → Transcreve (Groq) → Processa
  → [texto/imagem] direto
→ REGISTRA MENSAGEM (buffer) → PAUSA 7s → AGRUPA → DELETA buffer
→ Busca Histórico → Busca Prompt → Monta Contexto
→ AGENTE DE I.A. (LangChain + Claude Haiku 4.5)
  ├── Tool: Consulta Disponibilidade (WF 02)
  ├── Tool: Cria Agendamento (WF 03)
  └── Tool: Confirma Consulta (WF 04)
→ Prepara Resposta → Switch Canal → Envia (Telegram/WhatsApp)
→ Salva Histórico
```

## Dependências

- n8n rodando (`systemctl --user start n8n`)
- Credentials: Google Calendar OAuth, Telegram Bot, AIBee API key
- PostgreSQL (Neon) acessível
- Sub-workflows devem estar ativos no n8n

## Como importar

```bash
# Via n8n API
curl -X POST http://localhost:5678/api/v1/workflows \
  -H "X-N8N-API-KEY: $N8N_API_KEY" \
  -H "Content-Type: application/json" \
  -d @01-agente-universal.json
```

## Notas

- Não editar JSONs manualmente — exportar do n8n após alterações
- Backup antes de importar (n8n sobrescreve por ID)
- `toolWorkflow v2` manda dados no campo `query` (string), não campos nomeados

## Status 2026-11-18

| Verificação | Resultado |
|---|---|
| Workflow 01 | ✅ Arquivo presente (102KB) |
| Workflows 02-04 | ✅ Arquivos presentes |
| Security gate node | ✅ `security-gate-code-node.js` (14+ testes) |
| Status no n8n | ❓ Não verificado — verificar via API |

---

*Atualizado: 2026-11-18*
