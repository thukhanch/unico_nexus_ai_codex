#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$(pg_config --bindir):$PATH"
case "$(postgres --version)" in *" 16."*) ;; *) echo "O ensaio requer PostgreSQL 16." >&2; exit 1;; esac
shopt -s nullglob
tests=(checks/g3/*.test.mjs)
if ((${#tests[@]} == 0)); then
	echo "Nenhum teste PostgreSQL G3 encontrado." >&2
	 exit 1
fi

work=$(mktemp -d)
export LC_ALL=C PGUSER=nexus_api PGDATABASE=nexus PGPORT=55433
unset PGSERVICE PGHOSTADDR PGOPTIONS PGPASSWORD PGSSLMODE
cleanup() {
	if [[ -f "$work/cluster/data/postmaster.pid" ]]; then
		pg_ctl -D "$work/cluster/data" -m immediate -w stop >/dev/null
	fi
	rm -rf -- "$work"
}
trap cleanup EXIT

export PGHOST="$work/cluster/socket"
mkdir -m 700 -p "$PGHOST"
initdb -D "$work/cluster/data" --no-locale -E UTF8 -U postgres -A trust >/dev/null
pg_ctl -D "$work/cluster/data" -l "$work/postgres.log" \
	-o "-c listen_addresses='' -k $PGHOST -p $PGPORT" -w start >/dev/null
POSTGRES_USER=postgres API_DB_PASSWORD=fixture-local-api N8N_DB_PASSWORD=fixture-local-n8n \
	bash banco/01-isolamento.sh >/dev/null

node banco/migrate.mjs

# Gere o mesmo arquivo privado do caminho documentado, interceptando só a
# consulta de volumes; a chave gerada será passada ao verificador HTTP real.
credentials_home="$work/credentials-home"
mkdir -p "$credentials_home/.local/share/nexus-ia" "$work/docker-bin"
cat > "$work/docker-bin/docker" <<'DOCKER'
#!/usr/bin/env bash
[[ "$1" == --host && "$3" == volume && "$4" == ls ]]
DOCKER
chmod 700 "$work/docker-bin/docker"
for key_id in PRIMARY SECONDARY; do
	for env_name in LOCAL INTEGRACAO STAGING PRODUCAO; do
		unset "NEXUS_ENVELOPE_SECRET__${env_name}__N8N__${key_id}"
	done
done
HOME="$credentials_home" PATH="$work/docker-bin:$PATH" \
	bash scripts/ambiente local preparar
private_env="$credentials_home/.local/share/nexus-ia/g1.env"
[[ -f "$private_env" && $(stat -c %a "$private_env") == 600 ]]
set -a
# Generated values contain only hex/Base64 characters; this is not user input.
source "$private_env"
set +a
export PGPASSWORD=fixture-local-api
tests+=(checks/g3-compose-credential.test.mjs)
node --test "${tests[@]}"
echo "G3: sessões e envelope exercitados em PostgreSQL 16 descartável."
