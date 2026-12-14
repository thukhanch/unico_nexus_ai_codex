-- Migration 019: Fix RLS policies — strict mode (rejects empty/null tenant_id)
-- Data: 2026-06-02
-- Problema: Migration 002 criou policies que PERMITEM acesso quando app.tenant_id
--           é NULL ou ''. Isso significa que se o middleware não setar o tenant,
--           o user vê TODOS os dados. É um bypass de segurança.
-- Fix: DROP + recreate com lógica strict que REJEITA quando tenant não está setado.
--
-- Padrão strict:
--   current_setting('app.tenant_id', true) IS NOT NULL
--   AND current_setting('app.tenant_id', true) != ''
--   AND tenant_id::text = current_setting('app.tenant_id', true)

BEGIN;

-- Helper: todas as tabelas com RLS da migration 002
-- Nota: audit_log da 002 será substituída pela 018, mas dropar a policy antiga aqui

-- 1. agents
DROP POLICY IF EXISTS tenant_isolation_agents ON agents;
CREATE POLICY strict_tenant_agents ON agents FOR ALL
  USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

-- 2. appointments
DROP POLICY IF EXISTS tenant_isolation_appointments ON appointments;
CREATE POLICY strict_tenant_appointments ON appointments FOR ALL
  USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

-- 3. audit_log (from 002 — will coexist with 018's policy if table exists)
DROP POLICY IF EXISTS tenant_isolation_audit_log ON audit_log;
-- Note: migration 018 already creates strict_tenant_audit_log, so skip if exists

-- 4. availability_cache
DROP POLICY IF EXISTS tenant_isolation_availability_cache ON availability_cache;
CREATE POLICY strict_tenant_availability_cache ON availability_cache FOR ALL
  USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

-- 5. conversation_history
DROP POLICY IF EXISTS tenant_isolation_conversation_history ON conversation_history;
CREATE POLICY strict_tenant_conversation_history ON conversation_history FOR ALL
  USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

-- 7. conversations
DROP POLICY IF EXISTS tenant_isolation_conversations ON conversations;
CREATE POLICY strict_tenant_conversations ON conversations FOR ALL
  USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

-- 8. knowledge_base
DROP POLICY IF EXISTS tenant_isolation_knowledge_base ON knowledge_base;
CREATE POLICY strict_tenant_knowledge_base ON knowledge_base FOR ALL
  USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

-- 9. llm_interactions
DROP POLICY IF EXISTS tenant_isolation_llm_interactions ON llm_interactions;
CREATE POLICY strict_tenant_llm_interactions ON llm_interactions FOR ALL
  USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

-- 10. messages
DROP POLICY IF EXISTS tenant_isolation_messages ON messages;
CREATE POLICY strict_tenant_messages ON messages FOR ALL
  USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

-- 11. rate_limits
DROP POLICY IF EXISTS tenant_isolation_rate_limits ON rate_limits;
CREATE POLICY strict_tenant_rate_limits ON rate_limits FOR ALL
  USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

-- 12. reactivation_log
DROP POLICY IF EXISTS tenant_isolation_reactivation_log ON reactivation_log;
CREATE POLICY strict_tenant_reactivation_log ON reactivation_log FOR ALL
  USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

-- 13. sessoes_atendimento
DROP POLICY IF EXISTS tenant_isolation_sessoes_atendimento ON sessoes_atendimento;
CREATE POLICY strict_tenant_sessoes_atendimento ON sessoes_atendimento FOR ALL
  USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

-- 14. users
DROP POLICY IF EXISTS tenant_isolation_users ON users;
CREATE POLICY strict_tenant_users ON users FOR ALL
  USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

-- 15. workflow_logs
DROP POLICY IF EXISTS tenant_isolation_workflow_logs ON workflow_logs;
CREATE POLICY strict_tenant_workflow_logs ON workflow_logs FOR ALL
  USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

-- 16. tenants (usa id, não tenant_id)
DROP POLICY IF EXISTS tenant_isolation_tenants ON tenants;
CREATE POLICY strict_tenant_tenants ON tenants FOR ALL
  USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND id::text = current_setting('app.tenant_id', true))
  WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND id::text = current_setting('app.tenant_id', true));

-- Fix migration 003: feedback
DROP POLICY IF EXISTS tenant_feedback ON feedback;
CREATE POLICY strict_tenant_feedback ON feedback FOR ALL
  USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

-- Fix migration 005: consent_records + moderation_log
DROP POLICY IF EXISTS consent_records_tenant_isolation ON consent_records;
CREATE POLICY strict_tenant_consent_records ON consent_records FOR ALL
  USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

DROP POLICY IF EXISTS moderation_log_tenant_isolation ON moderation_log;
CREATE POLICY strict_tenant_moderation_log ON moderation_log FOR ALL
  USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

-- FORCE RLS: garante que table owner também é filtrado (M13/M14)
ALTER TABLE agents FORCE ROW LEVEL SECURITY;
ALTER TABLE appointments FORCE ROW LEVEL SECURITY;
ALTER TABLE availability_cache FORCE ROW LEVEL SECURITY;
ALTER TABLE conversation_history FORCE ROW LEVEL SECURITY;
ALTER TABLE conversations FORCE ROW LEVEL SECURITY;
ALTER TABLE knowledge_base FORCE ROW LEVEL SECURITY;
ALTER TABLE llm_interactions FORCE ROW LEVEL SECURITY;
ALTER TABLE messages FORCE ROW LEVEL SECURITY;
ALTER TABLE rate_limits FORCE ROW LEVEL SECURITY;
ALTER TABLE reactivation_log FORCE ROW LEVEL SECURITY;
ALTER TABLE sessoes_atendimento FORCE ROW LEVEL SECURITY;
ALTER TABLE users FORCE ROW LEVEL SECURITY;
ALTER TABLE workflow_logs FORCE ROW LEVEL SECURITY;
ALTER TABLE tenants FORCE ROW LEVEL SECURITY;
ALTER TABLE feedback FORCE ROW LEVEL SECURITY;
ALTER TABLE consent_records FORCE ROW LEVEL SECURITY;
ALTER TABLE moderation_log FORCE ROW LEVEL SECURITY;

INSERT INTO schema_migrations (version, description, applied_at)
VALUES ('019', 'Strict RLS policies — reject empty/null tenant_id + FORCE RLS', NOW())
ON CONFLICT (version) DO NOTHING;

COMMIT;
