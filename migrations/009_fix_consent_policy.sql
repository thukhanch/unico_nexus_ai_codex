-- Migration 009: Fix consent_records policy — add WITH CHECK
-- Data: 2026-05-29
-- Objetivo: Impedir INSERT cross-tenant em consent_records

BEGIN;

DROP POLICY IF EXISTS consent_records_tenant_isolation ON consent_records;

CREATE POLICY consent_records_strict ON consent_records FOR ALL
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

-- Also fix moderation_log policy (same issue from migration 005)
DROP POLICY IF EXISTS moderation_log_tenant_isolation ON moderation_log;

CREATE POLICY moderation_log_strict ON moderation_log FOR ALL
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

INSERT INTO schema_migrations (version, description, applied_at)
VALUES ('009', 'Fix consent_records and moderation_log policies: strict WITH CHECK', NOW())
ON CONFLICT (version) DO NOTHING;

COMMIT;
