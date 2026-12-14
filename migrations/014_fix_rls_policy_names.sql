-- Migration 014: Drop orphan RLS policies from migration 006
-- Data: 2026-06-02
-- Problema: Migration 011 tentou dropar policies de tool_calls/channels usando
--           nomes errados (tenant_isolation_tool_calls / tenant_isolation_channels).
--           As policies reais criadas pela 006 usam nomes invertidos:
--           tool_calls_tenant_isolation e channels_tenant_isolation.
--           Essas policies usam app.current_tenant_id (incorreto).
--           As policies corretas (strict_tenant_*) já existem via 011.

BEGIN;

-- Dropar policies órfãs que usam app.current_tenant_id
DROP POLICY IF EXISTS tool_calls_tenant_isolation ON tool_calls;
DROP POLICY IF EXISTS channels_tenant_isolation ON channels;

INSERT INTO schema_migrations (version, description, applied_at)
VALUES ('014', 'Drop orphan RLS policies (tool_calls_tenant_isolation, channels_tenant_isolation) that used wrong setting name', NOW())
ON CONFLICT (version) DO NOTHING;

COMMIT;
