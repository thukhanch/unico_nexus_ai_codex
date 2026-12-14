# database/ — Referência de Banco

DDL e seeds do PostgreSQL (Neon). Fonte de verdade do schema.

## Arquivos

| Arquivo | Descrição |
|---------|-----------|
| `schema.sql` | DDL completo — todas as tabelas, índices, constraints (v2.0 multi-tenant) |
| `seed-tenant-dr-joao.sql` | Dados de teste: insere tenant Dr. João José |

## Relação com migrations/

- `schema.sql` = estado final desejado (fonte de verdade)
- `migrations/` = passos incrementais para chegar lá

## Tabelas principais

- `tenants` — profissionais cadastrados (config, horários, status)
- `messages` — buffer de mensagens (agrupamento 7s)
- `conversation_history` — histórico de conversa por tenant
- `appointments` — agendamentos (status, data, paciente)

## Notas

- Host: Neon PostgreSQL (cloud)
- Toda query filtra por `tenant_id` (multi-tenant)
- Coluna de status usa `ativo` (não `active`)

## Status 2026-11-18

- **Schema:** v2.0 multi-tenant com 19 migrations no repo
- **Migrations aplicadas:** verificar via `schema_migrations` no Neon
- **Ação:** `psql "$DATABASE_URL" -c "SELECT * FROM schema_migrations ORDER BY applied_at DESC LIMIT 20"`

---

*Atualizado: 2026-11-18*
