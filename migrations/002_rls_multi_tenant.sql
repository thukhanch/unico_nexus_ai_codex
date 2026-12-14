-- Migration 002: Row Level Security (Multi-Tenant)
-- Data: 2026-05-20
-- Objetivo: Garantir isolamento total entre tenants via RLS
-- Mecanismo: current_setting('app.tenant_id') define o tenant ativo por sessão
-- IMPORTANTE: Usar role app_user (NOBYPASSRLS) para conexões da aplicação

-- ============================================================
-- 1. CRIAR ROLE DE APLICAÇÃO (sujeito ao RLS)
-- ============================================================
-- IMPORTANTE: Substituir $APP_USER_PASSWORD pela senha real antes de executar.
-- A senha deve vir de variável de ambiente ou secret manager.
-- Exemplo: export APP_USER_PASSWORD='sua-senha-segura'
--          sed -i "s/\$APP_USER_PASSWORD/$APP_USER_PASSWORD/" 002_rls_multi_tenant.sql
DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'app_user') THEN
        CREATE ROLE app_user LOGIN PASSWORD '$APP_USER_PASSWORD' NOBYPASSRLS;
    END IF;
END
$$;

-- Garantir atributos corretos
ALTER ROLE app_user LOGIN NOBYPASSRLS;

-- Conceder permissões ao app_user
GRANT USAGE ON SCHEMA public TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_user;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO app_user;

-- ============================================================
-- 2. HABILITAR RLS + FORCE (aplica mesmo ao table owner)
-- ============================================================
ALTER TABLE agents ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE availability_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversation_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE knowledge_base ENABLE ROW LEVEL SECURITY;
ALTER TABLE llm_interactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE rate_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE reactivation_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessoes_atendimento ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE workflow_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;

ALTER TABLE agents FORCE ROW LEVEL SECURITY;
ALTER TABLE appointments FORCE ROW LEVEL SECURITY;
ALTER TABLE audit_log FORCE ROW LEVEL SECURITY;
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

-- ============================================================
-- 3. POLICIES
-- Lógica: se app.tenant_id não está definido (vazio/NULL) → acesso total (modo admin)
--          se app.tenant_id está definido → filtra por tenant_id
-- ============================================================

CREATE POLICY tenant_isolation_agents ON agents FOR ALL
    USING (current_setting('app.tenant_id', true) = '' OR current_setting('app.tenant_id', true) IS NULL OR tenant_id::text = current_setting('app.tenant_id', true))
    WITH CHECK (current_setting('app.tenant_id', true) = '' OR current_setting('app.tenant_id', true) IS NULL OR tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY tenant_isolation_appointments ON appointments FOR ALL
    USING (current_setting('app.tenant_id', true) = '' OR current_setting('app.tenant_id', true) IS NULL OR tenant_id::text = current_setting('app.tenant_id', true))
    WITH CHECK (current_setting('app.tenant_id', true) = '' OR current_setting('app.tenant_id', true) IS NULL OR tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY tenant_isolation_audit_log ON audit_log FOR ALL
    USING (current_setting('app.tenant_id', true) = '' OR current_setting('app.tenant_id', true) IS NULL OR tenant_id::text = current_setting('app.tenant_id', true))
    WITH CHECK (current_setting('app.tenant_id', true) = '' OR current_setting('app.tenant_id', true) IS NULL OR tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY tenant_isolation_availability_cache ON availability_cache FOR ALL
    USING (current_setting('app.tenant_id', true) = '' OR current_setting('app.tenant_id', true) IS NULL OR tenant_id::text = current_setting('app.tenant_id', true))
    WITH CHECK (current_setting('app.tenant_id', true) = '' OR current_setting('app.tenant_id', true) IS NULL OR tenant_id::text = current_setting('app.tenant_id', true));


CREATE POLICY tenant_isolation_conversation_history ON conversation_history FOR ALL
    USING (current_setting('app.tenant_id', true) = '' OR current_setting('app.tenant_id', true) IS NULL OR tenant_id::text = current_setting('app.tenant_id', true))
    WITH CHECK (current_setting('app.tenant_id', true) = '' OR current_setting('app.tenant_id', true) IS NULL OR tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY tenant_isolation_conversations ON conversations FOR ALL
    USING (current_setting('app.tenant_id', true) = '' OR current_setting('app.tenant_id', true) IS NULL OR tenant_id::text = current_setting('app.tenant_id', true))
    WITH CHECK (current_setting('app.tenant_id', true) = '' OR current_setting('app.tenant_id', true) IS NULL OR tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY tenant_isolation_knowledge_base ON knowledge_base FOR ALL
    USING (current_setting('app.tenant_id', true) = '' OR current_setting('app.tenant_id', true) IS NULL OR tenant_id::text = current_setting('app.tenant_id', true))
    WITH CHECK (current_setting('app.tenant_id', true) = '' OR current_setting('app.tenant_id', true) IS NULL OR tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY tenant_isolation_llm_interactions ON llm_interactions FOR ALL
    USING (current_setting('app.tenant_id', true) = '' OR current_setting('app.tenant_id', true) IS NULL OR tenant_id::text = current_setting('app.tenant_id', true))
    WITH CHECK (current_setting('app.tenant_id', true) = '' OR current_setting('app.tenant_id', true) IS NULL OR tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY tenant_isolation_messages ON messages FOR ALL
    USING (current_setting('app.tenant_id', true) = '' OR current_setting('app.tenant_id', true) IS NULL OR tenant_id::text = current_setting('app.tenant_id', true))
    WITH CHECK (current_setting('app.tenant_id', true) = '' OR current_setting('app.tenant_id', true) IS NULL OR tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY tenant_isolation_rate_limits ON rate_limits FOR ALL
    USING (current_setting('app.tenant_id', true) = '' OR current_setting('app.tenant_id', true) IS NULL OR tenant_id::text = current_setting('app.tenant_id', true))
    WITH CHECK (current_setting('app.tenant_id', true) = '' OR current_setting('app.tenant_id', true) IS NULL OR tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY tenant_isolation_reactivation_log ON reactivation_log FOR ALL
    USING (current_setting('app.tenant_id', true) = '' OR current_setting('app.tenant_id', true) IS NULL OR tenant_id::text = current_setting('app.tenant_id', true))
    WITH CHECK (current_setting('app.tenant_id', true) = '' OR current_setting('app.tenant_id', true) IS NULL OR tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY tenant_isolation_sessoes_atendimento ON sessoes_atendimento FOR ALL
    USING (current_setting('app.tenant_id', true) = '' OR current_setting('app.tenant_id', true) IS NULL OR tenant_id::text = current_setting('app.tenant_id', true))
    WITH CHECK (current_setting('app.tenant_id', true) = '' OR current_setting('app.tenant_id', true) IS NULL OR tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY tenant_isolation_users ON users FOR ALL
    USING (current_setting('app.tenant_id', true) = '' OR current_setting('app.tenant_id', true) IS NULL OR tenant_id::text = current_setting('app.tenant_id', true))
    WITH CHECK (current_setting('app.tenant_id', true) = '' OR current_setting('app.tenant_id', true) IS NULL OR tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY tenant_isolation_workflow_logs ON workflow_logs FOR ALL
    USING (current_setting('app.tenant_id', true) = '' OR current_setting('app.tenant_id', true) IS NULL OR tenant_id::text = current_setting('app.tenant_id', true))
    WITH CHECK (current_setting('app.tenant_id', true) = '' OR current_setting('app.tenant_id', true) IS NULL OR tenant_id::text = current_setting('app.tenant_id', true));

-- Tabela tenants: filtra por id (não tenant_id)
CREATE POLICY tenant_isolation_tenants ON tenants FOR ALL
    USING (current_setting('app.tenant_id', true) = '' OR current_setting('app.tenant_id', true) IS NULL OR id::text = current_setting('app.tenant_id', true))
    WITH CHECK (current_setting('app.tenant_id', true) = '' OR current_setting('app.tenant_id', true) IS NULL OR id::text = current_setting('app.tenant_id', true));

-- ============================================================
-- 4. REGISTRAR MIGRATION
-- ============================================================
INSERT INTO schema_migrations (version, description, applied_at)
VALUES ('002', 'RLS multi-tenant isolation with FORCE', NOW())
ON CONFLICT DO NOTHING;
