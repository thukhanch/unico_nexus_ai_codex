-- Migration 018: Audit log table
-- Data: 2026-06-02
-- Requerido por: data-exclusion.js (H6), futuro painel admin

BEGIN;

CREATE TABLE IF NOT EXISTS audit_log (
  id BIGSERIAL PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  details JSONB,
  performed_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_log_tenant_action
  ON audit_log(tenant_id, action, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_log_entity
  ON audit_log(entity_type, entity_id);

-- RLS
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log FORCE ROW LEVEL SECURITY;

CREATE POLICY strict_tenant_audit_log ON audit_log FOR ALL
  USING (
    current_setting('app.tenant_id', true) IS NOT NULL
    AND current_setting('app.tenant_id', true) != ''
    AND tenant_id::text = current_setting('app.tenant_id', true)
  )
  WITH CHECK (
    current_setting('app.tenant_id', true) IS NOT NULL
    AND current_setting('app.tenant_id', true) != ''
    AND tenant_id::text = current_setting('app.tenant_id', true)
  );

-- app_user pode inserir e ler (nunca deletar audit)
GRANT SELECT, INSERT ON audit_log TO app_user;
GRANT USAGE, SELECT ON SEQUENCE audit_log_id_seq TO app_user;

-- admin_user pode ler tudo (para painel)
GRANT SELECT ON audit_log TO admin_user;

COMMENT ON TABLE audit_log IS 'Audit trail imutável para ações sensíveis (LGPD exclusion, config changes)';

INSERT INTO schema_migrations (version, description, applied_at)
VALUES ('018', 'Audit log table with RLS for LGPD compliance', NOW())
ON CONFLICT (version) DO NOTHING;

COMMIT;
