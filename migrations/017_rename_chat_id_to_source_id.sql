-- Migration 017: Rename chat_id → source_id in LGPD tables
-- Data: 2026-06-02
-- Problema: Migration 005 criou consent_records e moderation_log com coluna chat_id,
--           mas o código (consent.js, data-portability.js) usa source_id nas queries.
--           Queries falham em runtime com "column source_id does not exist".

BEGIN;

-- 1. consent_records: rename chat_id → source_id
ALTER TABLE consent_records RENAME COLUMN chat_id TO source_id;

-- Recriar index com novo nome de coluna
DROP INDEX IF EXISTS idx_consent_records_tenant_chat;
CREATE INDEX IF NOT EXISTS idx_consent_records_tenant_source
  ON consent_records(tenant_id, source_id);

-- 2. moderation_log: rename chat_id → source_id
ALTER TABLE moderation_log RENAME COLUMN chat_id TO source_id;

-- Recriar index com novo nome
DROP INDEX IF EXISTS idx_moderation_log_tenant_chat;
CREATE INDEX IF NOT EXISTS idx_moderation_log_tenant_source
  ON moderation_log(tenant_id, source_id);

INSERT INTO schema_migrations (version, description, applied_at)
VALUES ('017', 'Rename chat_id to source_id in consent_records and moderation_log', NOW())
ON CONFLICT (version) DO NOTHING;

COMMIT;
