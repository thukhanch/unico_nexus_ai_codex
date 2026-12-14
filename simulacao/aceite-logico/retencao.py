"""Modelo isolado do G0-12. Dados sintéticos, relógio UTC e provedores em memória."""
import calendar
import json
from copy import deepcopy
from datetime import datetime, timedelta, timezone

START = datetime(2026, 3, 1, 12, tzinfo=timezone.utc)
DAY = timedelta(days=1)


def six_months(start):
    year, month = divmod(start.year * 12 + start.month - 1 + 6, 12)
    day = min(start.day, calendar.monthrange(year, month + 1)[1])
    return start.replace(year=year, month=month + 1, day=day)


class Pilot:
    def __init__(self):
        self.state = {org: {"contact": "Nome-Antigo", "visits": ["encerrada", "futura"],
                            "chat": "texto fictício", "allow": True, "cache": "Nome-Antigo",
                            "outbox": ["lembrete"], "sent": []} for org in ("Alfa", "Beta")}
        self.logs = []
        self.alerts = []
        self.diagnostics = []
        self.backups = {}
        self.journal = []
        self.open = True
        self.sessions = {"s1": "Alfa"}
        self.exports = {}
        self.ops = {}
        self.calendar = set()
        self.write_attempts = 0
        self.pending = set()

    def snapshot(self, at):
        self.backups[at] = (deepcopy(self.state), len(self.journal))

    def rotate(self, at):
        self.backups = {k: v for k, v in self.backups.items() if at - k < 30 * DAY}

    def change(self, org, kind, value=None, record=True):
        row = self.state[org]
        if kind == "sair":
            row["allow"] = False
        elif kind == "apagar_chat":
            row["chat"] = None
        elif kind == "corrigir":
            row["contact"] = row["cache"] = value
        elif kind == "cancelar_futura":
            row["visits"] = ["cancelada" if s == "futura" else s for s in row["visits"]]
        if record:
            self.journal.append((org, kind, value))

    def dispatch(self, org):
        row = self.state[org]
        if self.open and row["allow"]:
            row["sent"].extend((x, row["contact"]) for x in row["outbox"])
        if self.open:
            row["outbox"].clear()

    def restore(self, at, journal, known_end):
        self.open = False
        snapshot, start = self.backups[at]
        self.state = deepcopy(snapshot)
        # known_end é a marca durável independente da cópia.
        if journal is None or len(journal) != known_end or start > known_end:
            return
        for entry in journal[start:]:
            self.change(*entry, record=False)
        self.open = True

    def export(self, session, delivery=None):
        org = self.sessions.get(session)
        if not org or not self.open:
            return None
        if delivery is not None:
            job = self.exports.get(delivery)
            if job != (session, org):
                return None
            return {org: deepcopy(self.state[org])}
        ticket = len(self.exports) + 1
        self.exports[ticket] = (session, org)
        return ticket

    def log_error(self, source, payload):
        entry = {"source": source, "ref": payload["ref"], "at": START}
        self.logs.append(entry)
        self.alerts.append({"ref": entry["ref"]})
        self.diagnostics.append(dict(entry))

    def audit(self, at, release_after_minimum=False):
        if release_after_minimum:
            self.logs = [entry for entry in self.logs if at <= six_months(entry["at"])]
        return len(self.logs)

    def reserve(self, org, msg, lost_reply=False):
        key = (org, msg)
        if self.ops.get(key) == "confirmada":
            return
        if key in self.calendar:
            self.ops[key] = "confirmada"
            return
        self.write_attempts += 1
        self.calendar.add(key)
        self.ops[key] = "incerta" if lost_reply else "confirmada"

    def cleanup(self, org, provider_ok):
        self.change(org, "apagar_chat")
        if not provider_ok:
            self.pending.add((org, "Calendar"))


def case1(p):
    original = list(p.state["Alfa"]["visits"])
    counts = []
    for age in (31, 91, 220):
        p.rotate(START + age * DAY)
        counts.append(p.state["Alfa"]["visits"].count("encerrada"))
    p.change("Alfa", "cancelar_futura")
    p.change("Alfa", "sair")
    return counts + [original[0] in p.state["Alfa"]["visits"]]


def case2(p):
    p.log_error("API", {"ref": "R1"})
    p.snapshot(START)
    counts = []
    for age in (29, 30):
        p.rotate(START + age * DAY)
        counts.append(len(p.backups))
    for when in (START.replace(month=8, day=31), START.replace(month=9)):
        counts.append(p.audit(when, release_after_minimum=True))
    # Limite de fim de mês em ano bissexto.
    counts.append(six_months(START.replace(year=2023, month=8, day=31)).date().isoformat())
    return counts


def case3(p):
    for source in ("API", "n8n"):
        p.log_error(source, {"ref": "R1", "telefone": "tel-fictício", "texto": "marcador", "token": "fictício"})
    return [[sorted(entry) for entry in sink] for sink in (p.logs, p.alerts, p.diagnostics)]


def case4(p):
    ticket = p.export("s1")
    scope = list(p.export("s1", ticket))
    del p.sessions["s1"]
    return [scope, p.export("s1", ticket)]


def case5(p):
    p.change("Alfa", "corrigir", "Nome-Correto")
    p.dispatch("Alfa")
    p.change("Alfa", "apagar_chat")
    r = p.state["Alfa"]
    return [r["contact"], r["cache"], r["sent"][0][1], r["chat"], r["visits"][-1]]


def case6(p):
    # Neste exemplo a combinação local + descrição identifica a pessoa.
    # Encerrada a finalidade, a combinação inteira sai das cópias geridas.
    record = {"id": "X", "local": "local único", "texto": "descrição identificável"}
    stores = {key: [dict(record)] for key in ("cadastro", "contexto", "derivada")}
    legal_hold = {"outro-registro"}
    for rows in stores.values():
        rows[:] = [row for row in rows if row["id"] in legal_hold]
    return {key: len(rows) for key, rows in stores.items()}


def case7(p):
    for _ in range(2):
        p.change("Alfa", "sair")
    p.change("Alfa", "apagar_chat")
    for org in p.state:
        p.dispatch(org)
    return [len(p.state[o]["sent"]) for o in ("Alfa", "Beta")]


def case8(p):
    p.snapshot(START)
    for kind, val in (("sair", None), ("corrigir", "Novo"), ("apagar_chat", None)):
        p.change("Alfa", kind, val)
    end = len(p.journal)
    p.restore(START, p.journal, end)
    p.dispatch("Alfa")
    r = p.state["Alfa"]
    repaired = [p.open, r["contact"], r["chat"], len(r["sent"])]
    p.restore(START, p.journal[:-1], end)
    p.dispatch("Alfa")
    return repaired + [p.open, p.export("s1"), len(p.state["Alfa"]["sent"])]


def case9(p):
    p.reserve("Alfa", "M7", lost_reply=True)
    first = p.ops[("Alfa", "M7")]
    p.change("Alfa", "apagar_chat")
    p.reserve("Alfa", "M7")
    p.reserve("Beta", "M7")
    return [first, len(p.calendar), p.write_attempts, p.ops[("Alfa", "M7")], p.ops[("Beta", "M7")]]


def case10(p):
    p.snapshot(START)
    def read_backup(role):
        return deepcopy(p.backups[START]) if role == "recuperacao" else None
    p.cleanup("Alfa", provider_ok=False)
    result = p.export("s1", p.export("s1"))
    return [read_backup("visitante"), read_backup("recuperacao") is not None,
            list(result), result["Alfa"]["chat"], sorted(list(k) for k in p.pending)]


CASES = [
    (case1, "histórico vigente aos 31, 91 e 220 dias; cancelamento e SAIR", [1, 1, 1, True]),
    (case2, "backup aos 29/30 dias; log ao fim de agosto e em 1/set; limite bissexto",
     [1, 0, 1, 1, "2024-02-29"]),
    (case3, "erro API e n8n com corpo, telefone e credencial fictícios",
     [[["at", "ref", "source"]] * 2, [["ref"]] * 2, [["at", "ref", "source"]] * 2]),
    (case4, "exportação do contato comum a Alfa e Beta; revogar sessão antes da entrega", [["Alfa"], None]),
    (case5, "corrigir nome, enviar pendência e eliminar chat com reserva futura",
     ["Nome-Correto", "Nome-Correto", "Nome-Correto", None, "futura"]),
    (case6, "fim da finalidade; fatos com endereço singular e texto livre", {"cadastro": 0, "contexto": 0, "derivada": 0}),
    (case7, "SAIR repetido em Alfa; apagar chat; drenar duas filas", [0, 1]),
    (case8, "restaurar com sequência completa e com lacuna", [True, "Novo", None, 0, False, None, 0]),
    (case9, "timeout após criar; limpar chat; replay e mesmo ID em outra empresa",
     ["incerta", 2, 2, "confirmada", "confirmada"]),
    (case10, "acesso à cópia por dois papéis; Calendar indisponível durante limpeza",
     [None, True, ["Alfa"], None, [["Alfa", "Calendar"]]]),
]


if __name__ == "__main__":
    failed = 0
    for i, (exercise, entrada, esperado) in enumerate(CASES, 1):
        observado = exercise(Pilot())
        ok = esperado == observado
        failed += int(not ok)
        print(json.dumps(dict(id=f"R{i:02}", entrada=entrada, esperado=esperado, observado=observado,
                              resultado="aprovado" if ok else "reprovado"), ensure_ascii=False))
    raise SystemExit(bool(failed))
