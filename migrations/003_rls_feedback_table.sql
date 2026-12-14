-- Migration 003: RLS para tabela feedback (faltou na 002)
-- Data: 2026-05-20
-- Objetivo: Garantir isolamento multi-tenant na tabela feedback
-- Contexto: A tabela feedback existe no schema.sql com tenant_id mas não foi
--           incluída na migration 002 que habilitou RLS nas demais tabelas.

-- ============================================================
-- 1. HABILITAR RLS + FORCE na tabela feedback
-- ============================================================
ALTER TABLE feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE feedback FORCE ROW LEVEL SECURITY;

-- ============================================================
-- 2. POLICY de isolamento por tenant
-- ============================================================
-- Lógica: se app.tenant_id não está definido → acesso total (modo admin)
--          se app.tenant_id está definido → filtra por tenant_id
CREATE POLICY tenant_isolation_feedback ON feedback FOR ALL
    USING (
        current_setting('app.tenant_id', true) = ''
        OR current_setting('app.tenant_id', true) IS NULL
        OR tenant_id::text = current_setting('app.tenant_id', true)
    )
    WITH CHECK (
        current_setting('app.tenant_id', true) = ''
        OR current_setting('app.tenant_id', true) IS NULL
        OR tenant_id::text = current_setting('app.tenant_id', true)
    );

-- ============================================================
-- 3. GRANT para app_user (caso não tenha sido coberto pelo DEFAULT PRIVILEGES)
-- ============================================================
GRANT SELECT, INSERT, UPDATE, DELETE ON feedback TO app_user;

-- ============================================================
-- 4. REGISTRAR MIGRATION
-- ============================================================
ALTER TABLE schema_migrations ADD COLUMN IF NOT EXISTS description TEXT;

INSERT INTO schema_migrations (version, description, applied_at)
VALUES ('003', 'RLS feedback table isolation', NOW())
ON CONFLICT DO NOTHING;
