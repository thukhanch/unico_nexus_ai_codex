"""G7: modelo de transacao em memoria, com duas origens ficticias."""
import json
from copy import deepcopy
from uuid import uuid4

ACCOUNTS = {"a": "empresa-a", "b": "empresa-b"}


class Model:
    def __init__(self):
        self.rows = {}
        self.copies = {}
        self.messages = set()

    def receive(self, account, event="1", name="Ana", claimed=None, echo=False, fail=False):
        if account not in ACCOUNTS or claimed not in (None, account) or echo:
            return "ignorado"
        msg = account, event
        if msg in self.messages:
            return "duplicado"
        # O commit publica cadastro, copia e mensagem em conjunto.
        staged = deepcopy(self)
        tenant = ACCOUNTS[account]
        key = tenant, account, "tel-ficticio"
        if key not in staged.rows:
            staged.rows[key] = dict(
                id=str(uuid4()), tenant_id=tenant, channel_account_id=account,
                source_id=key[-1], created_at=event, service=None, professional=None,
                intent=None, status="new", origin=None,
            )
        row = staged.rows[key]
        row.update(name=name, updated_at=event, last_interaction_at=event)
        staged.messages.add(msg)
        if fail:
            return "falha"
        staged.copies[row["id"]] = dict(row, capture_origin_id=account)
        self.__dict__.update(staged.__dict__)
        return "gravado"

    def central(self, role):
        if role != "seguranca":
            raise PermissionError
        return list(self.copies.values())

    def remove(self, lead_id):
        self.rows = {k: r for k, r in self.rows.items() if r["id"] != lead_id}
        self.copies.pop(lead_id, None)

    def counts(self):
        return [len(self.rows), len(self.copies), len(self.messages)]


def recapture(account, neighbor):
    m = Model()
    m.receive(account)
    m.receive(neighbor)
    a = ACCOUNTS[account], account, "tel-ficticio"
    b = ACCOUNTS[neighbor], neighbor, "tel-ficticio"
    old_id = m.rows[a]["id"]
    survivor = deepcopy(m.rows[b])
    original_copy = deepcopy(m.copies[survivor["id"]])
    m.remove(old_id)
    replay = m.receive(account)
    stayed_deleted = a not in m.rows and old_id not in m.copies
    m.receive(account, event="2")
    fresh_id = m.rows[a]["id"]
    m.receive(account, event="3", name="Novo")
    return {
        "reentrega_ignorada": replay == "duplicado" and stayed_deleted,
        "id_novo": fresh_id not in (old_id, survivor["id"]),
        "id_estavel": fresh_id == m.rows[a]["id"],
        "vizinho_intacto": m.rows[b] == survivor and m.copies.get(survivor["id"]) == original_copy,
        "espelho_atualizado": m.copies.get(fresh_id) == dict(m.rows[a], capture_origin_id=account),
        "contagens": m.counts(),
    }


def exercise(n):
    m = Model()
    if n == 7:
        return [recapture("a", "b"), recapture("b", "a")]
    if n == 1:
        m.receive("a")
        row, = m.rows.values()
        mirror, = m.central("seguranca")
        return [dict(row, capture_origin_id="a") == mirror, mirror["service"], m.counts()]
    if n == 2:
        # Duas ordens de chegada do mesmo evento; disputa real cabe ao PostgreSQL.
        runs = []
        for order in [(0, 1), (1, 0)]:
            m = Model()
            attempts = [lambda: m.receive("a"), lambda: m.receive("a")]
            states = [attempts[i]() for i in order]
            original_id = next(iter(m.rows.values()))["id"]
            m.receive("a", "2", "Bia")
            row, = m.central("seguranca")
            runs.append([states, m.counts(), row["name"], row["id"] == original_id, row["created_at"], row["capture_origin_id"]])
        return runs
    if n == 3:
        for account in ACCOUNTS:
            m.receive(account)
        return [[r["tenant_id"], r["capture_origin_id"]] for r in m.central("seguranca")]
    if n == 4:
        m.receive("a", fail=True)
        before = m.counts()
        m.receive("a")  # Commit confirmado; o chamador perde o retorno.
        replay = m.receive("a")
        return [before, replay, m.counts()]
    if n == 5:
        m.receive("a", claimed="b")
        m.receive("a", echo=True)
        m.receive("desconhecida")
        m.receive("a", event="valido")
        try:
            m.central("cliente")
            denied = False
        except PermissionError:
            denied = True
        return [m.counts(), denied, list(m.copies.values())[0]["capture_origin_id"]]
    m.receive("a")
    m.receive("b")
    a_id = m.rows[("empresa-a", "a", "tel-ficticio")]["id"]
    b_id = m.rows[("empresa-b", "b", "tel-ficticio")]["id"]
    stale = deepcopy(m)
    m.receive("a", event="2", name="Bia")
    fixed = m.copies[a_id]["name"]
    m.remove(a_id)
    decisions = [a_id]
    for lead_id in decisions:
        stale.remove(lead_id)
    return [fixed, {r["id"] for r in stale.rows.values()} == {b_id}, set(stale.copies) == {b_id}]


CASES = [
    ("Primeira captura com opcional nulo", [True, None, [1, 1, 1]]),
    ("Dois pedidos identicos, depois correcao", [[["gravado", "duplicado"], [1, 1, 2], "Bia", True, "1", "a"]] * 2),
    ("Mesmo telefone em duas empresas", [["empresa-a", "a"], ["empresa-b", "b"]]),
    ("Falha da copia e perda do retorno apos commit", [[0, 0, 0], "duplicado", [1, 1, 1]]),
    ("Origem divergente, eco e leitura pelo cliente", [[1, 1, 1], True, "a"]),
    ("Correcao, eliminacao aplicavel e restauracao", ["Bia", True, True]),
]
CASES.append(("Recaptura nas duas origens após exclusão e reentrega", [{
    "reentrega_ignorada": True, "id_novo": True, "id_estavel": True,
    "vizinho_intacto": True, "espelho_atualizado": True, "contagens": [2, 2, 4],
}] * 2))

if __name__ == "__main__":
    for n, (entry, expected) in enumerate(CASES, 1):
        observed = exercise(n)
        print(json.dumps(dict(id=f"G7-L{n:02}", entrada=entry, esperado=expected, observado=observed,
                              resultado="aprovado" if observed == expected else "reprovado")))
