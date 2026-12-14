#!/usr/bin/env bash
# Dois clusters descartáveis. As variáveis de conexão do ambiente nunca selecionam o alvo.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$(pg_config --bindir):$PATH"
case "$(postgres --version)" in *" 16."*) ;; *) echo "O ensaio requer PostgreSQL 16." >&2; exit 1;; esac
work=$(mktemp -d)
export LC_ALL=C PGUSER=nexus_api PGDATABASE=nexus PGPORT=55432
unset PGSERVICE PGHOSTADDR PGOPTIONS PGPASSWORD PGSSLMODE
cleanup() {
  for cluster in origin restore; do
    if [[ -f "$work/$cluster/data/postmaster.pid" ]]; then
      pg_ctl -D "$work/$cluster/data" -m immediate -w stop >/dev/null
    fi
  done
  rm -rf -- "$work"
}
trap cleanup EXIT
start_cluster() {
  local name=$1
  export PGHOST="$work/$name"
  mkdir -m 700 "$PGHOST"
  initdb -D "$PGHOST/data" --no-locale -E UTF8 -U postgres -A trust >/dev/null
  pg_ctl -D "$PGHOST/data" -l "$PGHOST/server.log" -o "-c listen_addresses='' -k $PGHOST -p $PGPORT" -w start >/dev/null
  POSTGRES_USER=postgres API_DB_PASSWORD=fixture-local-api N8N_DB_PASSWORD=fixture-local-n8n bash banco/01-isolamento.sh >/dev/null
}
fingerprint() {
  # ORDER BY no texto evita depender da ordem física após pg_restore.
  psql -XqtA -v ON_ERROR_STOP=1 <<'SQL' | sha256sum | cut -d' ' -f1
SELECT format('SELECT %L, to_jsonb(t)::text FROM %I.%I t ORDER BY to_jsonb(t)::text COLLATE "C"', schemaname || '.' || tablename, schemaname, tablename)
FROM pg_tables WHERE schemaname IN ('public', 'nexus') ORDER BY schemaname,tablename
\gexec
SQL
}
start_cluster origin
# Começa com os papéis e bancos de G1, inclusive quando dois processos sobem juntos.
node banco/migrate.mjs & first=$!
node banco/migrate.mjs & second=$!
wait "$first"
wait "$second"
node banco/migrate.mjs
# Uma migration alterada e um DDL que falha no meio precisam reprovar.
mkdir "$work/copied"
cp -R banco "$work/copied/"
ln -s "$PWD/node_modules" "$work/copied/node_modules"
first_sql=$(ls "$work/copied/banco/migrations" | head -1)
printf '\n-- fixture\n' >> "$work/copied/banco/migrations/$first_sql"
if node "$work/copied/banco/migrate.mjs" >/dev/null 2>&1; then echo 'Histórico divergente aceito'; exit 1; fi
cp "banco/migrations/$first_sql" "$work/copied/banco/migrations/$first_sql"
next=$(printf '%03d' "$(($(ls banco/migrations | wc -l) + 1))")
printf 'CREATE TABLE g2_incomplete(id int); SELECT 1 / 0;\n' > "$work/copied/banco/migrations/$next-failure.sql"
if node "$work/copied/banco/migrate.mjs" >/dev/null 2>&1; then echo 'Migration inválida aceita'; exit 1; fi
test "$(psql -XAtc "SELECT to_regclass('public.g2_incomplete') IS NULL")" = t
test "$(psql -XAtc "SELECT count(*) FROM schema_migrations")" = "$(ls banco/migrations | wc -l | xargs)"
node --test checks/g2/cadastro.test.mjs checks/g2/agenda.test.mjs checks/g2/atendimento.test.mjs
node --input-type=module <<'JS'
import pg from "pg";
import { createCadastroFixture } from "./checks/g2/fixtures.mjs";
const client = new pg.Client();
await client.connect();
try {
  await createCadastroFixture(client);
  await createCadastroFixture(client);
} finally {
  await client.end();
}
JS
before=$(fingerprint)
pg_dump -Fc -f "$work/backup.dump"
start_cluster restore
test "$(psql -XAtc "SELECT count(*) FROM pg_tables WHERE schemaname='public'")" = 0
pg_restore --exit-on-error --single-transaction -d nexus "$work/backup.dump"
test "$(fingerprint)" = "$before"
node banco/migrate.mjs
if PGUSER=nexus_n8n psql -XAtc 'SELECT 1' >/dev/null 2>&1; then echo 'Acesso cruzado aceito'; exit 1; fi
echo 'G2: migrations concorrentes, rollback, histórico e restore de dados conferidos.'
