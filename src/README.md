# src/ — Código-fonte

Organização feature-based: cada funcionalidade tem sua pasta com código + testes juntos.

## Módulos

| Pasta | Status | Descrição |
|-------|--------|-----------|
| `scheduling/` | ✅ Funcional | Parser de ações (agendar, cancelar, reagendar) |
| `session/` | ✅ Funcional | Gerenciamento de sessão por source_id (preparação para backend Node.js — não usado pelo n8n, que persiste via PostgreSQL) |
| `audio/` | ✅ Funcional | Handler Whisper (formatação, fallback, validação) |
| `calendar/` | ✅ Funcional | Slots disponíveis + formatação de agendamento |
| `channel/` | ✅ Funcional | Hardening de input (validação, normalização) |
| `security/` | ✅ Local/testado | Sanitização, rate limit, API key (D8), red team adversarial (32 cenários) |
| `lgpd/` | ✅ Local/testado | Consentimento e exclusão de dados (D8) |
| `moderation/` | ✅ Local/testado | Filtro de conteúdo por categoria (D8) |
| `health/` | ✅ Repo/testado | Health check de componentes (D9) |
| `observability/` | ✅ Repo/testado | Logger estruturado JSON (D9) |
| `handoff/` | ✅ Local/testado | Escalação e transbordo humano (D12) |
| `reports/` | ✅ Local/testado | Relatório diário do dono via Telegram (D12) |

## Convenções

- Testes ficam na mesma pasta do código (`*.test.js`)
- Headers JSDoc obrigatórios em todo arquivo
- TDD: teste falha → implementa → teste passa → refatora
- Rodar testes: `npm test` (Jest)

## Escopo

O núcleo desta primeira versão cobre atendimento, agenda, segurança, LGPD,
observabilidade e handoff. Não há módulo de CRM, financeiro ou estoque.

Os testes red-team estão integrados em `src/security/`.

## Histórico

| Data | Evento |
|---|---|
| 2026-11-18 | Auditoria revisada: o núcleo foi reduzido às funcionalidades de atendimento, agenda e segurança |
| 2026-06-03 | Auditoria: 569 testes green, lacunas identificadas |
