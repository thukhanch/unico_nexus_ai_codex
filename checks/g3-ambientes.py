"""Verifica a configuração efetiva com o plugin Compose e credenciais fictícias."""
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
DOCKER = shutil.which("docker")
if not DOCKER:
    raise SystemExit("Docker com Compose é obrigatório")

with tempfile.TemporaryDirectory() as tmp:
    home = Path(tmp)
    # Intercepta apenas 'config --quiet' para inspecionar o mesmo projeto sem iniciar serviços.
    shim = home / "docker"
    shim.write_text(f'''#!/bin/bash
set -eu
[[ "$1" == --host && "$2" == unix:///* ]]
if [[ "$3 $4" == "volume ls" ]]; then cat "$HOME/volumes"; exit; fi
[[ "${{@: -2:1}}" == config && "${{@: -1}}" == --quiet ]]
exec "{DOCKER}" "${{@:1:$#-1}}" --format json
''')
    shim.chmod(0o700)
    (home / "volumes").write_text("")
    env = dict(os.environ, HOME=tmp, DOCKER_HOST="unix:///var/run/docker.sock", PATH=tmp + ":" + os.environ["PATH"],
               API_DB_PASSWORD="senha-herdada-ficticia", COMPOSE_PROJECT_NAME="projeto-errado",
               MATRIZ_AMBIENTE="local", COMPOSE_FILE="/inexistente")
    def run(name, action):
        return subprocess.run([ROOT / "scripts/ambiente", name, action], env=env,
                              capture_output=True, check=False)

    for resource in ("pg", "n8n"):
        (home / "volumes").write_text("nexus-matriz-teste_" + resource)
        assert run("local", "preparar").returncode != 0
    (home / "volumes").write_text("")
    env["DOCKER_HOST"] = "tcp://example.invalid:2375"
    assert run("local", "preparar").returncode != 0
    env["DOCKER_HOST"] = "unix:///var/run/docker.sock"
    resources = set()
    passwords = set()
    envelope_keys = set()
    for name in ("local", "integracao", "staging", "producao"):
        assert run(name, "verificar").returncode != 0
        assert run(name, "preparar").returncode == 0
        assert run(name, "preparar").returncode != 0
        cfg = run(name, "verificar")
        assert cfg.returncode == 0, f"Compose recusou {name}"
        data = json.loads(cfg.stdout)
        project = "nexus-matriz-" + ("teste" if name == "local" else name)
        assert data["name"] == project
        api = data["services"]["api"]
        assert api["environment"]["MATRIZ_AMBIENTE"] == name
        private = home / ".local/share/nexus-ia" / ("g1.env" if name == "local" else name + ".env")
        keys = dict(line.split("=", 1) for line in private.read_text().splitlines())
        assert api["environment"]["PGPASSWORD"] == keys["API_DB_PASSWORD"]
        assert api["environment"]["PGPASSWORD"] != env["API_DB_PASSWORD"]
        assert data["services"]["postgres"]["environment"]["POSTGRES_PASSWORD"] == keys["POSTGRES_PASSWORD"]
        n8n = data["services"]["n8n"]["environment"]
        assert n8n["N8N_ENCRYPTION_KEY"] == keys["N8N_ENCRYPTION_KEY"]
        assert n8n["DB_POSTGRESDB_PASSWORD"] == keys["N8N_DB_PASSWORD"]
        current = {keys[key] for key in ("POSTGRES_PASSWORD", "API_DB_PASSWORD", "N8N_DB_PASSWORD", "N8N_ENCRYPTION_KEY")}
        assert len(current) == 4 and current.isdisjoint(passwords)
        passwords.update(current)
        active = {}
        for other in ("local", "integracao", "staging", "producao"):
            for key_id in ("PRIMARY", "SECONDARY"):
                other_name = f"NEXUS_ENVELOPE_SECRET__{other.upper()}__N8N__{key_id}"
                expected = keys[other_name] if other == name else ""
                assert re.fullmatch(r"[A-Za-z0-9+/]{43}=", expected) if other == name else expected == ""
                assert api["environment"][other_name] == expected
                if other == name:
                    active[key_id] = expected
        assert len(set(active.values())) == 2
        assert not set(active.values()).intersection(envelope_keys)
        envelope_keys.update(active.values())
        ports = [p for s in data["services"].values() for p in s.get("ports", [])]
        assert len(ports) == 2 and all(p["host_ip"] == "127.0.0.1" for p in ports)
        names = {v["name"] for v in [*data["networks"].values(), *data["volumes"].values()]}
        names.update(str(p["published"]) for p in ports)
        assert len(names) == 5 and names.isdisjoint(resources)
        resources.update(names)
        private.chmod(0o644)
        assert run(name, "verificar").returncode != 0

    legacy = home / ".local/share/nexus-ia/g1.env"
    local_values = dict(line.split("=", 1) for line in legacy.read_text().splitlines())
    legacy_values = {key: local_values[key] for key in ("POSTGRES_PASSWORD", "API_DB_PASSWORD", "N8N_DB_PASSWORD", "N8N_ENCRYPTION_KEY")}
    legacy.write_text("".join(f"{key}={value}\n" for key, value in legacy_values.items()))
    legacy.chmod(0o600)
    compatible = run("local", "verificar")
    assert compatible.returncode == 0, "arquivo G1 sem chaves de envelope deixou de ser compatível"
    legacy_config = json.loads(compatible.stdout)
    for other in ("local", "integracao", "staging", "producao"):
        for key_id in ("PRIMARY", "SECONDARY"):
            name = f"NEXUS_ENVELOPE_SECRET__{other.upper()}__N8N__{key_id}"
            assert legacy_config["services"]["api"]["environment"][name] == ""
print("4 ambientes: recursos, destino, segredos, loopback e compatibilidade G1 conferidos")
