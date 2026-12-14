# migrations/ — SQL Versionado

Migrations incrementais do schema PostgreSQL.

## Arquivos

| Migration | Descrição |
|-----------|-----------|
| `001_init.sql` | Baseline: reconcilia schema existente no Neon (v1/v2) + adiciona `tenant_id` em `conversation_history` |
| `002_rls_multi_tenant.sql` | Habilita RLS multi-tenant, role `app_user` e policies por `app.tenant_id` |
| `003_rls_feedback_table.sql` | Completa RLS/grants da tabela `feedback` |
| `005_lgpd_consent.sql` | Cria `consent_records`, `moderation_log` e `api_key_hash` com `tenant_id UUID` |
| `006_tool_calls_channels.sql` | Cria `tool_calls` (auditoria de tools do agente) e `channels` (multi-canal futuro) com RLS |
| `007_rls_strict.sql` | RLS restritivo: nega acesso quando `app.tenant_id` não definido + role `admin_user` |
| `008_rate_limit_events.sql` | Tabela `rate_limit_events` para rate limiting DB-backed |
| `009_fix_consent_policy.sql` | Fix policies consent_records e moderation_log com WITH CHECK |
| `010_api_key_rotation.sql` | Colunas `expires_at` e `previous_hash` para rotação de API keys |
| `011_fix_tool_calls_channels_rls.sql` | Fix RLS em tool_calls e channels |
| `012_audit_log_access.sql` | Tabela audit_log para trilha de acesso |
| `013_security_incidents.sql` | Tabela security_incidents + triggers |
| `014_fix_rls_policy_names.sql` | Fix nomes de políticas RLS |
| `015_fix_admin_password.sql` | Recriação de role com senha literal |
| `016_message_buffer.sql` | Tabela message_buffer para deduplicação |
| `017_rename_chat_id_to_source_id.sql` | Renomeia chat_id → source_id |
| `018_audit_log.sql` | Tabela audit_log consolidada |
| `019_rls_strict_policies.sql` | Policies RLS strict para todas as tabelas |

## Convenções

- Formato: `NNN_descricao.sql` (numeração sequencial)
- Cada migration tem header com data, contexto e o que altera
- Idempotente quando possível (`IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`)
- Fonte de verdade final: `database/schema.sql`

## Como aplicar

```bash
# Aplicar todas em ordem
for f in migrations/0*.sql; do psql $DATABASE_URL -f "$f"; done
```

## Estado 2026-11-18

- **Repo:** migrations 001-003 e 005-019 (a migração de billing está fora do escopo)
- **CRONOGRAMA.md fase 2:** migrations 006-011 aplicadas no Neon
- **Verificar:** executar no Neon para confirmar estado real

**Ação:** `psql "$DATABASE_URL" -c "SELECT * FROM schema_migrations ORDER BY applied_at DESC LIMIT 20"`

---

*Atualizado: 2026-11-18*
