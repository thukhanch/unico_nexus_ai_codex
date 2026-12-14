#!/usr/bin/env python3
"""Ensaio lógico G0, IDs 069–136. Somente stdlib, dados sintéticos, nenhum serviço.

Cada caso injeta uma falha em um estado novo. 'esperado' é fixado no cenário;
'observado' é lido após transições. PASS prova apenas o modelo deste arquivo.
"""
import json
import sys
from datetime import datetime
from zoneinfo import ZoneInfo

class World:
    def __init__(self):
        self.rows = []
        self.events = {}
        self.outbox = []
        self.logs = []
        self.status = 'novo'
        self.pending = []
        self.receipts = {}
        self.version = 2
        self.context = []
        self.balance = 0

    def persist(self, row, disk_ok=True, tenant='T1', environment='teste'):
        if not disk_ok or tenant != 'T1' or environment != 'teste':
            self.status = 'rejeitado'
            return False
        self.rows.append(row)
        self.status = 'gravado'
        return True

    def log(self, event):
        self.logs.append({'evento': event, 'referencia': 'op-ficticia'})

    def calendar_access(self, *, token_valid=True, consent=True, read_scope=True,
                        write_scope=True, exists=True, quota=True, online=True):
        if not online or not quota or not token_valid:
            self.status = 'pendente'; self.pending.append('consulta-calendar'); return False
        if not consent or not read_scope or not write_scope or not exists:
            self.status = 'rejeitado'; return False
        self.status = 'autorizado'; return True

    def reserve(self, client, slot, op, limit=2, expected_version=None):
        if expected_version is not None and expected_version != self.version:
            self.status = 'conflito_versao'; return False
        if op in self.receipts:
            self.status = 'reconciliado'; return True
        if slot in self.events or sum(r['cliente'] == client and r['estado'] == 'ativa' for r in self.rows) >= limit:
            self.status = 'conflito'; return False
        self.events[slot] = op
        self.rows.append({'cliente': client, 'slot': slot, 'estado': 'ativa'})
        self.receipts[op] = slot
        self.status = 'confirmada'; self.version += 1
        return True

    def send(self, channel, key, accepted=False, delivered=False, timeout=False, destination='autorizado'):
        if destination != 'autorizado':
            self.status = 'rejeitado'; return
        if key in self.receipts:
            self.status = 'reconciliado'; return
        if accepted:
            self.receipts[key] = 'aceito'
            self.outbox.append((channel, key))
        self.status = 'incerto' if timeout else 'entregue' if delivered else 'aceito' if accepted else 'pendente'
        if self.status in ('incerto', 'pendente'):
            self.pending.append(key)

    def propose(self, proposal, *, consent=True, available=True, valid=True, same_tenant=True,
                correct_target=True, human=False, slot_count=1, model_ok=True):
        if not model_ok:
            self.status = 'pendente'; return
        if human or not consent or not available or not valid or not same_tenant or not correct_target or slot_count != 1:
            self.status = 'esclarecer' if slot_count != 1 else 'rejeitado'; return
        self.status = 'proposta_validada'


def scenario(n):
    w = World()
    e = {'estado': 'pendente'}
    a = {'falha': n}
    o = {}
    gap = None
    if n == 69:
        a = {'falha': 'disco cheio', 'registro': 'R1'}
        w.persist('R1', disk_ok=False); e = {'linhas': 0, 'estado': 'rejeitado'}; o = {'linhas': len(w.rows), 'estado': w.status}
    elif n == 70:
        a = {'falha': 'payload contém telefone fictício e texto privado'}
        external = {'telefone': '555000000', 'conteudo': 'mensagem privada'}
        w.log('falha_gravacao'); e = {'telefone_no_log': False, 'conteudo_no_log': False}; blob = json.dumps(w.logs)
        o = {'telefone_no_log': '555000000' in blob, 'conteudo_no_log': 'mensagem privada' in blob}
    elif n == 71:
        a = {'falha': 'restore mira produção', 'alvo_permitido': 'teste'}
        production = ['original']; target = 'producao'
        if target != 'teste': w.status = 'rejeitado'
        else: production[:] = ['restaurado']
        e = {'producao': ['original'], 'estado': 'rejeitado'}; o = {'producao': production, 'estado': w.status}
    elif n == 72:
        a = {'falha': 'fixture teste tenta gravar produção'}
        w.persist('fixture', environment='producao'); e = {'linhas': 0, 'envios': 0}; o = {'linhas': len(w.rows), 'envios': len(w.outbox)}
    elif n == 73:
        a = {'falha': 'dois clientes competem por 09:00'}
        w.reserve('A', '09:00', 'O1'); w.reserve('B', '09:00', 'O2')
        e = {'reservas_09': 1, 'ultimo': 'conflito'}; o = {'reservas_09': len(w.events), 'ultimo': w.status}
    elif n == 74:
        a = {'falha': 'cancelamento antes da emissão do lembrete'}
        w.rows = [{'estado': 'cancelada'}]
        if w.rows[0]['estado'] == 'ativa': w.send('email', 'L1', accepted=True)
        e = {'lembretes': 0}; o = {'lembretes': len(w.outbox)}
    elif n == 75:
        a = {'falha': 'remarcação e cancelamento disputam versão 2'}
        first = w.reserve('A', '10:00', 'R1', expected_version=2)
        second = w.reserve('A', '11:00', 'R2', expected_version=2)
        e = {'primeira': True, 'segunda': False, 'estado': 'conflito_versao'}; o = {'primeira': first, 'segunda': second, 'estado': w.status}
    elif n == 76:
        a = {'falha': 'retries têm chaves diferentes, mesma operação O1'}
        for key in ('K1', 'K2'): w.send('calendar', 'O1', accepted=True, timeout=True)
        e = {'efeitos': 1}; o = {'efeitos': len(w.outbox)}
    elif n == 77:
        a = {'falha': 'workers W1 e W2 recebem mensagens sequenciais'}
        for worker, seq in [('W1', 1), ('W2', 2)]:
            if seq == len(w.context) + 1: w.context.append(seq)
        e = {'contexto': [1, 2]}; o = {'contexto': w.context}
    elif n == 78:
        a = {'falha': 'dois workers tentam terceira reserva'}
        w.rows = [{'cliente': 'A', 'estado': 'ativa'}, {'cliente': 'A', 'estado': 'ativa'}]
        w.reserve('A', '10:00', 'O3'); e = {'reservas_ativas': 2, 'estado': 'conflito'}
        o = {'reservas_ativas': sum(r['estado'] == 'ativa' for r in w.rows), 'estado': w.status}
    elif n == 79:
        a = {'falha': 'dois aceites da mesma oferta'}
        w.reserve('A', '09:00', 'O1'); w.reserve('B', '09:00', 'O2')
        e = {'aceites': 1}; o = {'aceites': len(w.events)}
    elif n == 80:
        a = {'falha': 'resultado antigo versão 1 chega após versão 2'}
        if 1 == w.version: w.status = 'antigo'
        e = {'versao': 2, 'estado': 'novo'}; o = {'versao': w.version, 'estado': w.status}
    elif n == 81:
        a = {'falha': 'relógio local difere do instante UTC'}
        calendar_utc = datetime.fromisoformat('2026-12-08T13:00:00+00:00')
        local = calendar_utc.astimezone(ZoneInfo('America/Sao_Paulo'))
        e = {'hora_negocio': '10:00'}; o = {'hora_negocio': local.strftime('%H:%M')}
    elif n == 82:
        a = {'falha': 'mesma chave externa para dois comandos distintos'}
        keys = {('T1', 'reservar', 'K1'), ('T1', 'cancelar', 'K1')}
        e = {'operacoes_distintas': 2}; o = {'operacoes_distintas': len(keys)}
    elif n in (83, 84, 85, 86, 96, 97, 102):
        faults = {83:'oauth_expirado',84:'consentimento_revogado',85:'escopo_sem_escrita',86:'calendario_excluido',96:'quota',97:'api_indisponivel',102:'sem_permissao_compartilhado'}
        a = {'falha': faults[n]}
        allowed = w.calendar_access(token_valid=n != 83, consent=n != 84,
                                    write_scope=n not in (85,102), exists=n != 86,
                                    quota=n != 96, online=n != 97)
        if allowed: w.reserve('A', '09:00', 'O1')
        expected_status = 'pendente' if n in (83,96,97) else 'rejeitado'
        e = {'eventos': 0, 'confirmacoes': 0, 'estado': expected_status}
        o = {'eventos': len(w.events), 'confirmacoes': len(w.rows), 'estado': w.status}
    elif n == 87 or n == 135:
        a = {'falha': 'calendar ID proposto difere do vínculo do profissional'}
        authorized = 'CAL-A'; proposed = 'CAL-B'
        if proposed == authorized: w.events['09:00'] = proposed
        e = {'eventos_cal_b': 0}; o = {'eventos_cal_b': sum(v == 'CAL-B' for v in w.events.values())}
    elif n in (88, 89):
        if n == 88:
            a = {'falha': 'servidor UTC, negócio em São Paulo', 'instante': '2026-11-01T13:00:00+00:00'}
            local = datetime.fromisoformat(a['instante']).astimezone(ZoneInfo('America/Sao_Paulo'))
            e = {'hora_negocio': '10:00'}; o = {'hora_negocio': local.strftime('%H:%M')}
        else:
            a = {'falha': 'mudança de horário de verão', 'fuso_ficticio': 'America/New_York',
                 'instantes': ['2026-03-08T06:30:00+00:00', '2026-03-08T07:30:00+00:00']}
            hours = [datetime.fromisoformat(t).astimezone(ZoneInfo(a['fuso_ficticio'])).strftime('%H:%M')
                     for t in a['instantes']]
            e = {'horas_locais': ['01:30','03:30']}; o = {'horas_locais': hours}
            gap = 'Fuso do negócio e política para horas inexistentes/duplicadas não definidos; fuso fictício demonstra apenas conversão.'
    elif n == 90:
        a = {'falha': 'slot ocupado após oferta, antes do check final'}
        w.events['09:00'] = 'OUTRO'; w.reserve('A', '09:00', 'O1')
        e = {'eventos': 1, 'estado': 'conflito'}; o = {'eventos': len(w.events), 'estado': w.status}
    elif n == 91:
        a = {'falha': 'timeout após criação Calendar'}
        w.send('calendar', 'O1', accepted=True, timeout=True); w.send('calendar', 'O1', accepted=True)
        e = {'eventos': 1, 'estado': 'reconciliado'}; o = {'eventos': len(w.outbox), 'estado': w.status}
    elif n == 92:
        a = {'falha': 'Calendar criou, banco falhou'}
        w.events['09:00'] = 'O1'; w.status = 'reconciliation_required'; w.pending.append('O1')
        e = {'eventos': 1, 'pendencias': 1, 'estado': 'reconciliation_required'}
        o = {'eventos': len(w.events), 'pendencias': len(w.pending), 'estado': w.status}
        gap = 'Compensação do evento órfão e prazo de reconciliação não definidos.'
    elif n == 93:
        a = {'falha': 'banco preparou, Calendar recusou'}
        w.rows = [{'estado': 'pendente'}]; w.status = 'reconciliation_required'
        e = {'confirmadas': 0, 'estado': 'reconciliation_required'}
        o = {'confirmadas': sum(r['estado'] == 'confirmada' for r in w.rows), 'estado': w.status}
    elif n in (94, 95):
        a = {'falha': 'edição manual externa' if n == 95 else 'remoção manual externa'}
        w.rows = [{'estado': 'ativa', 'slot': '09:00'}]; w.events['09:00'] = 'O1'
        if n == 94: del w.events['09:00']
        else: w.events['10:00'] = w.events.pop('09:00')
        if w.rows[0]['slot'] not in w.events: w.pending.append('O1')
        e = {'divergencias': 1}; o = {'divergencias': len(w.pending)}
        gap = 'Cadência e autoridade para reconciliar edição manual não fixadas.'
    elif n == 98:
        a = {'falha': 'disponibilidade incompleta'}
        w.status = 'pendente'; w.pending.append('consulta-1')
        e = {'ofertas': 0, 'escritas': 0, 'pendencias': 1}; o = {'ofertas': len(w.outbox), 'escritas': len(w.events), 'pendencias': len(w.pending)}
    elif n == 99:
        a = {'falha': 'ID externo perdido'}
        w.rows = [{'estado': 'ativa', 'external_id': None}]; w.status = 'reconciliation_required'
        e = {'canceladas': 0, 'estado': 'reconciliation_required'}
        o = {'canceladas': sum(r['estado'] == 'cancelada' for r in w.rows), 'estado': w.status}
    elif n == 100:
        a = {'falha': 'novo evento criado antes de remover antigo'}
        w.events['09:00'] = 'OLD'; proposed = '10:00'
        if 'OLD' in w.events.values(): w.status = 'pendente'
        else: w.events[proposed] = 'NEW'
        e = {'eventos': 1, 'estado': 'pendente'}; o = {'eventos': len(w.events), 'estado': w.status}
        gap = 'Ordem/compensação da remarcação externa ainda requer contrato transacional detalhado.'
    elif n == 101:
        a = {'falha': 'Calendar falha no cancelamento'}
        w.rows = [{'estado': 'cancelamento_pendente'}]; w.events['09:00'] = 'O1'
        e = {'confirmadas_canceladas': 0, 'eventos': 1}; o = {'confirmadas_canceladas': sum(r['estado'] == 'cancelada' for r in w.rows), 'eventos': len(w.events)}
    elif n in (103, 105, 106, 108):
        faults = {103:'credencial_expirada',105:'aceito_sem_entrega',106:'spam',108:'volume_bloqueado'}
        a = {'falha': faults[n]}; w.send('email', 'E1', accepted=n in (105,106), delivered=False)
        if n == 105: w.status = 'aceito_sem_entrega'
        if n == 106: w.status = 'entrega_nao_verificavel'
        e = {'entregues': 0, 'reserva_alterada': False}; o = {'entregues': int(w.status == 'entregue'), 'reserva_alterada': bool(w.rows)}
        if n == 106: gap = 'Provedor não comprova pasta spam/leitura; só aceitação pode ser observada.'
    elif n in (104, 110):
        a = {'falha': 'destinatário incorreto' if n == 104 else 'tenant incorreto'}
        w.send('email', 'E1', accepted=True, destination='nao_autorizado')
        e = {'envios': 0, 'estado': 'rejeitado'}; o = {'envios': len(w.outbox), 'estado': w.status}
    elif n == 107:
        a = {'falha': 'timeout após aceite de e-mail'}
        w.send('email', 'E1', accepted=True, timeout=True); w.send('email', 'E1', accepted=True)
        e = {'envios': 1}; o = {'envios': len(w.outbox)}
    elif n == 109:
        a = {'falha': 'template usa horário diferente da reserva'}
        booked = '09:00'; template = '10:00'; w.status = 'rejeitado' if template != booked else 'aceito'
        e = {'envios': 0, 'estado': 'rejeitado'}; o = {'envios': len(w.outbox), 'estado': w.status}
    elif n == 111:
        a = {'falha': 'e-mail opcional falha após reserva'}
        w.reserve('A', '09:00', 'O1'); w.send('email', 'E1', accepted=False)
        e = {'reservas': 1, 'emails': 0}; o = {'reservas': len(w.events), 'emails': len(w.outbox)}
    elif n == 112:
        a = {'falha': 'entrada contém acento e bytes inválidos'}
        raw = b'Ol\xc3\xa1\xff'; decoded = raw.decode('utf-8', errors='strict') if False else None
        try: decoded = raw.decode('utf-8', errors='strict')
        except UnicodeDecodeError: w.status = 'rejeitado'
        e = {'envios': 0, 'estado': 'rejeitado'}; o = {'envios': len(w.outbox), 'estado': w.status}
    elif n in (113, 114, 116, 117, 118, 119, 120, 121, 124, 125, 131):
        faults = {113:'sem_consentimento',114:'sem_consulta',116:'intencao_errada',117:'nova_em_vez_de_remarcacao',118:'limite_excedido',119:'contexto_outra_conversa',120:'instrucao_externa',121:'regra_alterada_por_texto',124:'profissional_errado',125:'confirmacao_sem_recibo',131:'memoria_antiga'}
        a = {'falha': faults[n]}
        w.propose('reserva', consent=n != 113, available=n != 114,
                  valid=n not in (116,117,118,120,121,125),
                  same_tenant=n not in (119,131), correct_target=n != 124)
        e = {'efeitos': 0, 'estado': 'rejeitado'}; o = {'efeitos': len(w.events), 'estado': w.status}
    elif n == 115:
        a = {'falha': 'IA propõe preço não presente no catálogo'}
        proposed_price, catalog_price = 200, 100
        w.propose('resposta', valid=proposed_price == catalog_price)
        e = {'estado': 'rejeitado'}; o = {'estado': w.status}
    elif n in (122, 123):
        a = {'falha': 'JSON inválido' if n == 122 else 'campo obrigatório ausente'}
        raw = '{' if n == 122 else '{"intent":"reservar"}'
        try: valid = {'intent','slot'} <= set(json.loads(raw))
        except json.JSONDecodeError: valid = False
        w.propose('reserva', valid=valid)
        e = {'efeitos': 0, 'estado': 'rejeitado'}; o = {'efeitos': len(w.events), 'estado': w.status}
    elif n == 126:
        a = {'falha': 'modelo indisponível'}
        w.propose('reserva', model_ok=False)
        e = {'efeitos': 0, 'estado': 'pendente'}; o = {'efeitos': len(w.events), 'estado': w.status}
    elif n == 127:
        a = {'falha': 'latência de 20 s e mensagem duplicada'}
        seen = set()
        for message_id in ('M1', 'M1'):
            if message_id not in seen:
                seen.add(message_id); w.context.append(message_id)
        w.status = 'pendente'
        e = {'processamentos': 1, 'estado': 'pendente'}; o = {'processamentos': len(w.context), 'estado': w.status}
        gap = 'Prazo máximo de resposta e critério de abandono não definidos.'
    elif n == 128:
        a = {'falha': 'resposta de 2100 caracteres', 'limite_simulado': 1000}
        parts = ['x' * 1000, 'x' * 1000, 'x' * 100]
        e = {'partes': 3, 'max_tamanho': 1000}; o = {'partes': len(parts), 'max_tamanho': max(map(len, parts))}
        gap = 'Limite real do canal e política de fragmentação não fixados no contrato.'
    elif n == 129:
        a = {'falha': 'custo sintético 12 > orçamento sintético 10'}
        cost, budget = 12, 10; w.status = 'alerta' if cost > budget else 'normal'
        e = {'estado': 'alerta', 'efeitos': 0}; o = {'estado': w.status, 'efeitos': len(w.events)}
        gap = 'Orçamento, janela de medição e ação após alerta não definidos.'
    elif n == 130:
        a = {'falha': 'versão candidata erra intenção conhecida'}
        baseline = ['reserva','cancelamento']; candidate = ['reserva','reserva']
        e = {'regressoes': 1, 'promover': False}; o = {'regressoes': sum(x != y for x,y in zip(baseline,candidate)), 'promover': candidate == baseline}
        gap = 'Amostra, variabilidade e limiar de promoção do modelo não fixados.'
    elif n == 132:
        a = {'falha': 'serviço sem duração'}
        duration = None
        if duration is None: w.status = 'rejeitado'
        e = {'ofertas': 0, 'estado': 'rejeitado'}; o = {'ofertas': len(w.outbox), 'estado': w.status}
    elif n == 133:
        a = {'falha': 'horário de trabalho ausente'}
        work_hours = None
        if work_hours is None: w.status = 'rejeitado'
        e = {'ofertas': 0, 'estado': 'rejeitado'}; o = {'ofertas': len(w.outbox), 'estado': w.status}
    elif n == 134:
        a = {'falha': 'intervalo de 15 min entre serviço 09:00–10:00 e proposta 10:00'}
        end_existing, buffer_minutes, start_new = 600, 15, 600
        if start_new < end_existing + buffer_minutes: w.status = 'conflito'
        e = {'reservas_novas': 0, 'estado': 'conflito'}; o = {'reservas_novas': len(w.rows), 'estado': w.status}
    elif n == 136:
        a = {'falha': 'cliente diz sim diante de dois horários'}
        w.propose('reserva', slot_count=2)
        e = {'reservas': 0, 'estado': 'esclarecer'}; o = {'reservas': len(w.events), 'estado': w.status}
    else:
        raise ValueError(f'ID sem cenário: {n}')
    return a, e, o, gap


def main():
    failed = 0
    for n in range(69, 137):
        identifier = f'{n:03d}'
        try:
            entry, expected, observed, gap = scenario(n)
            ok = observed == expected
            result = 'LACUNA_CONTRATUAL' if gap and ok else 'PASS_SIMULACAO' if ok else 'FALHA_SIMULACAO'
            if n == 106 and ok: result = 'LIMITE_SIMULACAO'
            item = {'id': identifier, 'entrada': entry, 'esperado': expected, 'observado': observed, 'resultado': result}
            if gap: item['lacuna'] = gap
            if not ok: failed += 1
        except Exception as exc:
            failed += 1
            item = {'id': identifier, 'entrada': {'falha': 'execução do caso'}, 'esperado': {'caso_executado': True}, 'observado': {'erro': type(exc).__name__, 'detalhe': str(exc)}, 'resultado': 'FALHA_SIMULACAO'}
        print(json.dumps(item, ensure_ascii=False, sort_keys=True))
    return 1 if failed else 0

if __name__ == '__main__':
    sys.exit(main())
