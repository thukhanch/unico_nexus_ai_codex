-- Migration 016: Message Buffer table for deduplication
-- Data: 2026-06-02
-- Problema: O buffer 7s no n8n pode gerar race conditions quando duas
--           mensagens do mesmo user trigam execuções concorrentes.
-- Solução: Tabela de buffer com lock (SELECT FOR UPDATE SKIP LOCKED)
--          garante que só uma execução processa mensagens de cada user.

BEGIN;

CREATE TABLE IF NOT EXISTS message_buffer (
  id BIGSERIAL PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  source_id TEXT NOT NULL,
  content TEXT NOT NULL,
  message_type TEXT NOT NULL DEFAULT 'text',
  execution_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE INDEX IF NOT EXISTS idx_message_buffer_lookup
  ON message_buffer(source_id, tenant_id, processed, created_at DESC);

-- RLS
ALTER TABLE message_buffer ENABLE ROW LEVEL SECURITY;
ALTER TABLE message_buffer FORCE ROW LEVEL SECURITY;

CREATE POLICY strict_tenant_message_buffer ON message_buffer FOR ALL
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

GRANT SELECT, INSERT, UPDATE, DELETE ON message_buffer TO app_user;
GRANT USAGE, SELECT ON SEQUENCE message_buffer_id_seq TO app_user;

-- Cleanup: mensagens processadas com mais de 1 hora podem ser deletadas
COMMENT ON TABLE message_buffer IS 'Buffer de mensagens para dedup do workflow 7s. Cleanup via cron.';

INSERT INTO schema_migrations (version, description, applied_at)
VALUES ('016', 'Message buffer table for 7s dedup with RLS', NOW())
ON CONFLICT (version) DO NOTHING;

COMMIT;
