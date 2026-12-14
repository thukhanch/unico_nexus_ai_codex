-- Migration 001: Baseline + adiciona tenant_id em conversation_history
-- Agente Universal Matriz
-- Criado: 2026-05-17
-- Contexto: Schema já existe no Neon (v1/v2 com colunas em português)
--           Esta migration apenas reconcilia o que falta.

BEGIN;

-- Registrar que esta migration foi aplicada
CREATE TABLE IF NOT EXISTS schema_migrations (
    version TEXT PRIMARY KEY,
    applied_at TIMESTAMP DEFAULT NOW()
);

-- Adicionar tenant_id na conversation_history (faltava para multi-tenant)
ALTER TABLE conversation_history
    ADD COLUMN IF NOT EXISTS tenant_id UUID DEFAULT '00000000-0000-0000-0000-000000000001';

-- Adicionar metadata na conversation_history (útil para contexto)
ALTER TABLE conversation_history
    ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}';

-- Criar índice composto para busca multi-tenant
CREATE INDEX IF NOT EXISTS idx_history_source_tenant
    ON conversation_history(source_id, tenant_id);

-- Registrar migration
INSERT INTO schema_migrations (version) VALUES ('001_baseline')
ON CONFLICT (version) DO NOTHING;

COMMIT;
