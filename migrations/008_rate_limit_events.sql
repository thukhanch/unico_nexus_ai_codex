-- Migration 008: Rate Limit Events table (DB-backed rate limiting)
-- Data: 2026-05-29
-- Objetivo: Tabela para rate limiting persistente (substitui in-memory)

BEGIN;

CREATE TABLE IF NOT EXISTS rate_limit_events (
  id BIGSERIAL PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  source_id TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_rate_limit_events_lookup
  ON rate_limit_events(source_id, tenant_id, created_at DESC);

-- Auto-cleanup: partição por tempo não necessária para MVP
-- Usar cleanup periódico via função cleanupOldEvents()

-- RLS
ALTER TABLE rate_limit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE rate_limit_events FORCE ROW LEVEL SECURITY;

CREATE POLICY strict_tenant_rate_limit_events ON rate_limit_events FOR ALL
  USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

GRANT SELECT, INSERT, DELETE ON rate_limit_events TO app_user;
GRANT USAGE, SELECT ON SEQUENCE rate_limit_events_id_seq TO app_user;

INSERT INTO schema_migrations (version, description, applied_at)
VALUES ('008', 'Rate limit events table for DB-backed rate limiting', NOW())
ON CONFLICT (version) DO NOTHING;

COMMIT;
