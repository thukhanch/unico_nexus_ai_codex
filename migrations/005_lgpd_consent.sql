-- Migration 005: LGPD Consent + API Key Hash
-- Data: 2026-05-25
-- Objetivo: Tabela de consentimento LGPD + coluna api_key_hash em tenants
-- Contexto: D8 do trilho — LGPD, segurança, moderação

BEGIN;

-- 1. Tabela de registros de consentimento
CREATE TABLE IF NOT EXISTS consent_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  chat_id TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'whatsapp',
  consent_given BOOLEAN NOT NULL,
  consent_text TEXT NOT NULL,
  response_raw TEXT,
  ip_address TEXT,
  collected_at TIMESTAMP NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_consent_records_tenant_chat
  ON consent_records(tenant_id, chat_id);

CREATE INDEX IF NOT EXISTS idx_consent_records_collected
  ON consent_records(collected_at);

-- 2. RLS para consent_records
ALTER TABLE consent_records ENABLE ROW LEVEL SECURITY;

CREATE POLICY consent_records_tenant_isolation ON consent_records
  FOR ALL
  USING (
    tenant_id = current_setting('app.tenant_id', true)
    OR current_setting('app.tenant_id', true) IS NULL
  );

GRANT SELECT, INSERT, UPDATE ON consent_records TO app_user;

-- 3. Coluna api_key_hash em tenants
ALTER TABLE tenants
  ADD COLUMN IF NOT EXISTS api_key_hash TEXT;

-- 4. Tabela de log de moderação
CREATE TABLE IF NOT EXISTS moderation_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  chat_id TEXT NOT NULL,
  message_text TEXT NOT NULL,
  category TEXT NOT NULL,
  confidence NUMERIC(3,2) NOT NULL,
  blocked BOOLEAN NOT NULL DEFAULT false,
  action_taken TEXT NOT NULL DEFAULT 'allow',
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_moderation_log_tenant
  ON moderation_log(tenant_id, created_at);

ALTER TABLE moderation_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY moderation_log_tenant_isolation ON moderation_log
  FOR ALL
  USING (
    tenant_id = current_setting('app.tenant_id', true)
    OR current_setting('app.tenant_id', true) IS NULL
  );

GRANT SELECT, INSERT ON moderation_log TO app_user;

-- 5. Registrar migration
INSERT INTO schema_migrations (version, description, applied_at)
VALUES ('005', 'LGPD consent records + api_key_hash + moderation_log', NOW())
ON CONFLICT (version) DO NOTHING;

COMMIT;
