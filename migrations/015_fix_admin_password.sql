-- Migration 015: Fix admin_user password
-- Data: 2026-06-02
-- Problema: Migration 007 criou admin_user com password literal '$ADMIN_USER_PASSWORD'
--           (string, não variável shell). Este script corrige usando psql \set.
--
-- USO: Executar com envsubst ou passar a variável via psql:
--   ADMIN_USER_PASSWORD='senha_real' envsubst < migrations/015_fix_admin_password.sql | psql $DATABASE_URL
--   OU
--   psql $DATABASE_URL -v admin_pw="'senha_real'" -f migrations/015_fix_admin_password.sql

BEGIN;

-- Abordagem compatível com envsubst (deploy via scripts/apply-migrations.sh)
ALTER ROLE admin_user WITH PASSWORD '${ADMIN_USER_PASSWORD}';

INSERT INTO schema_migrations (version, description, applied_at)
VALUES ('015', 'Fix admin_user password (was literal placeholder string)', NOW())
ON CONFLICT (version) DO NOTHING;

COMMIT;
