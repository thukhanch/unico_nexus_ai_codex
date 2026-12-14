"""Executa os modelos locais e exige cada ID esperado exatamente uma vez."""
import hashlib
import json
import re
import subprocess
import sys
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
MATRIX = HERE.parent / "matriz-testes-serial-matriz-universal.md"
SCENARIOS = {
    n: title for n, title in re.findall(r"^\d+\. \*\*Teste (\d{3})\*\* — (.+)$",
                                        MATRIX.read_text(), re.M)
}
SUITES = [
    ("001-068.py", list(range(1, 69))),
    ("069-136.py", list(range(69, 137))),
    ("137-204.py", list(range(137, 205))),
    ("205-261.py", list(range(205, 262))),
    ("composicao.py", [f"C{i:02}" for i in range(1, 41)]),
    ("leads.py", [f"G7-L{i:02}" for i in range(1, 8)]),
    ("retencao.py", [f"R{i:02}" for i in range(1, 11)]),
]
PASS = {"PASS_SIMULACAO", "passou na simulação", "aprovado", "PASS"}
GAP = {"LACUNA_CONTRATUAL", "LACUNA_CONTRATO", "lacuna do contrato; simulação coerente"}


def classification(row):
    raw = row["resultado"]
    if raw in PASS:
        return "passou"
    if raw in GAP:
        return "ressalva"
    if raw == "LIMITE_SIMULACAO":
        return "limite"
    return "divergência"


def run():
    if set(SCENARIOS) != {f"{i:03}" for i in range(1, 262)}:
        raise ValueError("A matriz-fonte mudou de numeração.")
    results = []
    def digest(path):
        return hashlib.sha256(path.read_bytes()).hexdigest()
    hashes = {MATRIX.name: digest(MATRIX)}
    for filename, ids in SUITES:
        script = HERE / filename
        hashes[filename] = digest(script)
        process = subprocess.run([sys.executable, str(script)], capture_output=True, text=True)
        if process.stderr.strip():
            print(process.stderr, file=sys.stderr)
        cases = [json.loads(line) for line in process.stdout.splitlines()]
        expected_ids = [f"{i:03}" if isinstance(i, int) else i for i in ids]
        if [row["id"] for row in cases] != expected_ids:
            raise ValueError(f"Casos ausentes, duplicados ou fora de ordem em {filename}.")
        for row in cases:
            if not {"entrada", "esperado", "observado", "resultado"} <= row.keys():
                raise ValueError(f"Caso incompleto em {filename}: {row['id']}")
            if row["id"] in SCENARIOS:
                row["risco_catalogado"] = SCENARIOS[row["id"]]
            row["parecer_modelo"] = classification(row)
        if process.returncode and not any(row["parecer_modelo"] == "divergência" for row in cases):
            raise ValueError(f"Erro de execução em {filename}")
        results.extend(cases)
    smoke = HERE.parent / "workflow-simulation.mjs"
    hashes[smoke.name] = digest(smoke)
    proc = subprocess.run(["node", str(smoke)], capture_output=True, text=True)
    smoke_report = json.loads((HERE.parent / "simulation-report.json").read_text())
    if len(smoke_report["tests"]) != 13 or not proc.stdout.startswith("Simulation:"):
        raise ValueError("Suite de smoke incompleta")
    for i, item in enumerate(smoke_report["tests"], 1):
        row = dict(id=f"S{i:02}", entrada=item["name"], esperado="PASS",
                   observado=item, resultado=item["status"])
        row["parecer_modelo"] = classification(row)
        results.append(row)
    counts = {name: dict(Counter(r["parecer_modelo"] for r in results if check(r["id"])))
              for name, check in (("matriz", str.isdecimal), ("composicao", lambda k:k.startswith("C")),
                                  ("leads", lambda k:k.startswith("G7-L")), ("retencao", lambda k:k.startswith("R")), ("smoke", lambda k:k.startswith("S")))}
    out = dict(escopo="simulação de planejamento, dados fictícios, sem provedores",
               hashes_sha256=hashes, totais=counts, casos=results)
    report = HERE / "resultado.json"
    temporary = report.with_suffix(".tmp")
    temporary.write_text(json.dumps(out, ensure_ascii=False, indent=2) + "\n")
    temporary.replace(report)
    print(json.dumps(counts, ensure_ascii=False))
    return int(any(row["parecer_modelo"] == "divergência" for row in results))


if __name__ == "__main__":
    sys.exit(run())
