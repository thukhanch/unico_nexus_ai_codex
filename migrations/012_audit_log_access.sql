-- Migration 012: Audit Log de Acesso a Dados Pessoais
-- Data: 2026-05-31
-- Objetivo: Registrar quem acessou quais dados pessoais e quando (LGPD Art. 46)
-- Retenção: 5 anos

BEGIN;

CREATE TABLE IF NOT EXISTS audit_log_access (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  actor TEXT NOT NULL,              -- quem acessou (source_id, admin_email, system)
  actor_type TEXT NOT NULL DEFAULT 'system' CHECK (actor_type IN ('patient', 'admin', 'system', 'operator')),
  action TEXT NOT NULL CHECK (action IN ('read', 'export', 'delete', 'update', 'consent_grant', 'consent_revoke')),
  resource_type TEXT NOT NULL,      -- tabela/entidade acessada (messages, appointments, etc)
  resource_id TEXT,                 -- ID do recurso específico (opcional)
  source_id TEXT,                   -- titular dos dados acessados
  details JSONB DEFAULT '{}',       -- metadados adicionais
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Índices para queries de auditoria
CREATE INDEX IF NOT EXISTS idx_audit_access_tenant ON audit_log_access(tenant_id);
CREATE INDEX IF NOT EXISTS idx_audit_access_source ON audit_log_access(source_id);
CREATE INDEX IF NOT EXISTS idx_audit_access_actor ON audit_log_access(actor);
CREATE INDEX IF NOT EXISTS idx_audit_access_created ON audit_log_access(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_access_action ON audit_log_access(action);

-- RLS
ALTER TABLE audit_log_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log_access FORCE ROW LEVEL SECURITY;

CREATE POLICY strict_tenant_audit_log_access ON audit_log_access FOR ALL
  USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

-- Grants
GRANT SELECT, INSERT ON audit_log_access TO app_user;

-- Comentários
COMMENT ON TABLE audit_log_access IS 'Log de auditoria de acesso a dados pessoais (LGPD Art. 46). Retenção: 5 anos.';
COMMENT ON COLUMN audit_log_access.actor IS 'Quem realizou a ação (source_id do paciente, email do admin, ou "system")';
COMMENT ON COLUMN audit_log_access.action IS 'Tipo de ação: read, export, delete, update, consent_grant, consent_revoke';
COMMENT ON COLUMN audit_log_access.resource_type IS 'Entidade acessada: messages, appointments, consent_records, etc';
COMMENT ON COLUMN audit_log_access.source_id IS 'Titular dos dados que foram acessados';

INSERT INTO schema_migrations (version, description, applied_at)
VALUES ('012', 'Audit log de acesso a dados pessoais (LGPD Art. 46)', NOW())
ON CONFLICT (version) DO NOTHING;

COMMIT;
