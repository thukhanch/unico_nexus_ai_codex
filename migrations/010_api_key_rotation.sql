-- Migration 010: API Key Rotation support
-- Data: 2026-05-29
-- Objetivo: Adicionar expires_at e previous_hash para rotação de keys

BEGIN;

ALTER TABLE tenants ADD COLUMN IF NOT EXISTS api_key_expires_at TIMESTAMP;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS api_key_previous_hash TEXT;

INSERT INTO schema_migrations (version, description, applied_at)
VALUES ('010', 'API key rotation: expires_at + previous_hash columns', NOW())
ON CONFLICT (version) DO NOTHING;

COMMIT;
