-- Migration 007: RLS Strict — Deny when tenant_id not set
-- Data: 2026-05-29
-- Objetivo: Inverter lógica RLS para NEGAR acesso quando app.tenant_id não definido
-- Impacto: app_user sem SET app.tenant_id = 0 rows. admin_user = bypass total.

BEGIN;

-- 1. Criar role admin separada (BYPASSRLS para operações administrativas)
-- NOTA: $ADMIN_USER_PASSWORD é substituído por envsubst em apply-migrations.sh.
--       NUNCA aplicar esta migration diretamente via psql sem substituir o placeholder.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'admin_user') THEN
    IF '$ADMIN_USER_PASSWORD' = '' OR '$ADMIN_USER_PASSWORD' LIKE '$%' THEN
      RAISE EXCEPTION 'ADMIN_USER_PASSWORD not substituted — run via scripts/apply-migrations.sh';
    END IF;
    CREATE ROLE admin_user LOGIN PASSWORD '$ADMIN_USER_PASSWORD' BYPASSRLS;
  END IF;
END
$$;

ALTER ROLE admin_user LOGIN BYPASSRLS;

GRANT USAGE ON SCHEMA public TO admin_user;
GRANT ALL ON ALL TABLES IN SCHEMA public TO admin_user;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO admin_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO admin_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO admin_user;

-- 2. Dropar policies antigas (permissivas — acesso total quando tenant_id vazio)
DROP POLICY IF EXISTS tenant_isolation_agents ON agents;
DROP POLICY IF EXISTS tenant_isolation_appointments ON appointments;
DROP POLICY IF EXISTS tenant_isolation_audit_log ON audit_log;
DROP POLICY IF EXISTS tenant_isolation_availability_cache ON availability_cache;
DROP POLICY IF EXISTS tenant_isolation_conversation_history ON conversation_history;
DROP POLICY IF EXISTS tenant_isolation_conversations ON conversations;
DROP POLICY IF EXISTS tenant_isolation_knowledge_base ON knowledge_base;
DROP POLICY IF EXISTS tenant_isolation_llm_interactions ON llm_interactions;
DROP POLICY IF EXISTS tenant_isolation_messages ON messages;
DROP POLICY IF EXISTS tenant_isolation_rate_limits ON rate_limits;
DROP POLICY IF EXISTS tenant_isolation_reactivation_log ON reactivation_log;
DROP POLICY IF EXISTS tenant_isolation_sessoes_atendimento ON sessoes_atendimento;
DROP POLICY IF EXISTS tenant_isolation_users ON users;
DROP POLICY IF EXISTS tenant_isolation_workflow_logs ON workflow_logs;
DROP POLICY IF EXISTS tenant_isolation_tenants ON tenants;

-- 3. Recriar policies RESTRITIVAS
-- Regra: app.tenant_id DEVE estar definido e não vazio, senão 0 rows

CREATE POLICY strict_tenant_agents ON agents FOR ALL
  USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY strict_tenant_appointments ON appointments FOR ALL
  USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY strict_tenant_audit_log ON audit_log FOR ALL
  USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY strict_tenant_availability_cache ON availability_cache FOR ALL
  USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));


CREATE POLICY strict_tenant_conversation_history ON conversation_history FOR ALL
  USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY strict_tenant_conversations ON conversations FOR ALL
  USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY strict_tenant_knowledge_base ON knowledge_base FOR ALL
  USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY strict_tenant_llm_interactions ON llm_interactions FOR ALL
  USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY strict_tenant_messages ON messages FOR ALL
  USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY strict_tenant_rate_limits ON rate_limits FOR ALL
  USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY strict_tenant_reactivation_log ON reactivation_log FOR ALL
  USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY strict_tenant_sessoes_atendimento ON sessoes_atendimento FOR ALL
  USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY strict_tenant_users ON users FOR ALL
  USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY strict_tenant_workflow_logs ON workflow_logs FOR ALL
  USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

-- Tabela tenants: filtra por id (não tenant_id)
CREATE POLICY strict_tenant_tenants ON tenants FOR ALL
  USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND id::text = current_setting('app.tenant_id', true))
  WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND id::text = current_setting('app.tenant_id', true));

-- 4. Registrar migration
INSERT INTO schema_migrations (version, description, applied_at)
VALUES ('007', 'RLS strict: deny access when app.tenant_id not set; admin_user role with BYPASSRLS', NOW())
ON CONFLICT (version) DO NOTHING;

COMMIT;
