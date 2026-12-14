-- Migration 011: Fix RLS on tool_calls and channels
-- Data: 2026-05-30
-- Problema: Migration 006 usou 'app.current_tenant_id' em vez de 'app.tenant_id'
-- Também faltava FORCE ROW LEVEL SECURITY

BEGIN;

-- 1. Fix tool_calls
ALTER TABLE tool_calls FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation_tool_calls ON tool_calls;

CREATE POLICY strict_tenant_tool_calls ON tool_calls FOR ALL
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

-- 2. Fix channels
ALTER TABLE channels FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation_channels ON channels;

CREATE POLICY strict_tenant_channels ON channels FOR ALL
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

-- 3. Also fix FORCE on consent_records and moderation_log (from migration 005)
ALTER TABLE consent_records FORCE ROW LEVEL SECURITY;
ALTER TABLE moderation_log FORCE ROW LEVEL SECURITY;

INSERT INTO schema_migrations (version, description, applied_at)
VALUES ('011', 'Fix RLS: tool_calls/channels use app.tenant_id; FORCE RLS on all tables', NOW())
ON CONFLICT (version) DO NOTHING;

COMMIT;
