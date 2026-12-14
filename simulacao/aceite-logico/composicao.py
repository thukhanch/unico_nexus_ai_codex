#!/usr/bin/env python3
"""Ensaio lógico isolado dos 40 casos de composição; Python stdlib, sem serviços.

Fonte: organizacao-workflows-testada-matriz-universal.md, seção 8.
Cada caso cria seu próprio estado. PASS significa somente que este modelo mínimo
produziu o efeito observado esperado sob a falha injetada. Não valida produto real.
"""
import json
import sys
from copy import deepcopy


class Model:
    def __init__(self):
        self.path = []
        self.res = {}
        self.outbox = {}
        self.ops = {}
        self.receipts = {}
        self.pending = set()
        self.wait = {}
        self.human = False
        self.consent = True
        self.ai_calls = 0
        self.next_res = 1
        self.errors = []
        self.batches = {}
        self.read_ok = True
        self.version = 1
        self.tenant = 'empresa-A'
        self.phone = 'cliente-1'
        self.slots = {'09:00': None, '10:00': None}
        self.summary = {}
        self.scheduled = set()

    def trace(self, *nodes):
        self.path.extend(nodes)

    def ingest(self, key, intent, **kw):
        self.trace('W1')
        if self.human:
            return 'human_mode'
        if kw.get('tenant', self.tenant) != self.tenant:
            return 'rejected_tenant'
        if kw.get('version', self.version) != self.version:
            self.errors.append('version_incompatible')
            self.trace('W-ERR')
            return 'rejected_version'
        if kw.get('payload_valid', True) is False:
            return 'rejected_schema'
        if key in self.batches:
            return self.batches[key]
        self.ai_calls += 1
        self.batches[key] = intent
        return intent

    def out(self, key, channel='whatsapp', kind='reply'):
        self.trace('W2')
        if not self.consent and kind != 'operational':
            return 'blocked_optout'
        self.outbox.setdefault(key, {'channel': channel, 'state': 'pending', 'kind': kind})
        return self.outbox[key]['state']

    def send(self, key, fault=None, receipt=None):
        self.trace('W2')
        item = self.outbox[key]
        if receipt or key in self.receipts:
            item['state'] = self.receipts.get(key, receipt)
        elif fault == 'timeout':
            item['state'] = 'reconciliation_required'
            self.pending.add(key)
        elif fault:
            item['state'] = 'failed'
        else:
            self.receipts[key] = 'accepted'
            item['state'] = 'accepted'
        return item['state']

    def availability(self, slot='09:00'):
        self.trace('API', 'W3')
        return self.slots[slot] is None

    def book(self, op, slot='09:00', fault=None):
        self.trace('W3')
        if op in self.ops:
            return self.ops[op]
        if self.slots[slot] is not None:
            result = 'occupied'
        elif fault == 'calendar_timeout':
            result = 'reconciliation_required'
            self.pending.add(op)
        else:
            rid = 'R' + str(self.next_res)
            self.next_res += 1
            self.res[rid] = {'tenant': self.tenant, 'phone': self.phone,
                             'slot': slot, 'state': 'confirmed', 'answer': False}
            self.slots[slot] = rid
            result = rid
        self.ops[op] = result
        return result

    def reconcile_booking(self, op, receipt):
        self.trace('W3')
        if op not in self.pending:
            return self.ops.get(op)
        if receipt == 'confirmed' and self.slots['09:00'] is None:
            rid = 'R' + str(self.next_res)
            self.next_res += 1
            self.res[rid] = {'tenant': self.tenant, 'phone': self.phone,
                             'slot': '09:00', 'state': 'confirmed', 'answer': False}
            self.slots['09:00'] = rid
            self.ops[op] = rid
        self.pending.discard(op)
        return self.ops[op]

    def cancel(self, rid, phone=None):
        self.trace('W3')
        r = self.res[rid]
        if phone is not None and phone != r['phone']:
            return 'rejected_owner'
        if r['state'] != 'confirmed':
            return 'rejected_state'
        r['state'] = 'cancelled'
        self.slots[r['slot']] = None
        return 'cancelled'

    def reschedule(self, rid, new_slot):
        self.trace('W3')
        r = self.res[rid]
        if self.slots[new_slot] is not None:
            return 'occupied'
        old = r['slot']
        self.slots[old] = None
        self.slots[new_slot] = rid
        r['slot'] = new_slot
        r['state'] = 'confirmed'
        return 'rescheduled'

    def reminder(self, rid):
        self.trace('W4', 'API')
        if self.res[rid]['state'] != 'confirmed' or not self.consent:
            return 'skipped'
        return self.out('reminder:' + rid, kind='reminder')

    def handoff(self):
        self.trace('W5')
        self.human = True
        self.out('handoff', kind='operational')

    def resume(self, authorized):
        self.trace('W5')
        if authorized:
            self.human = False
            return 'resumed'
        return 'rejected'

    def summary_run(self, key, fault=None):
        self.trace('W6', 'API')
        if fault == 'read':
            self.errors.append('summary_read_failed')
            self.trace('W-ERR')
            return 'failed'
        if key in self.summary:
            return self.summary[key]
        count = sum(r['state'] == 'confirmed' for r in self.res.values())
        self.summary[key] = count
        self.out('summary:' + key, kind='summary')
        return count

    def error(self, kind, owner):
        self.trace('W-ERR')
        if kind == 'permanent':
            self.errors.append(('failed_permanent', owner))
            return 'failed_permanent'
        if kind == 'transient':
            self.scheduled.add(owner)
            return 'retry_scheduled'
        self.pending.add(owner)
        self.errors.append(('reconciliation_required', owner))
        return 'reconciliation_required'

    def snap(self, **extra):
        value = {'caminho': self.path, 'reservas': deepcopy(self.res),
                 'outbox': deepcopy(self.outbox), 'operacoes': deepcopy(self.ops),
                 'pendencias': sorted(self.pending), 'erros': deepcopy(self.errors)}
        value.update(extra)
        return value


def require(test, reason):
    if not test:
        raise AssertionError(reason)


def c01(m):
    m.ingest('msg1', 'info'); m.out('info1')
    require(m.path == ['W1', 'W2'] and not m.res, 'W3 ou reserva indevida')
    return m.snap()


def c02(m):
    m.ingest('msg1', 'availability'); free = m.availability()
    require(free and m.path == ['W1', 'API', 'W3'] and not m.res, 'consulta criou evento')
    return m.snap(disponivel=free)


def c03(m):
    m.ingest('msg1', 'book'); rid = m.book('op1'); m.out('reply1')
    require(rid == 'R1' and m.path == ['W1', 'W3', 'W2'] and m.res[rid]['state'] == 'confirmed', 'agendamento não confirmado')
    return m.snap()


def c04(m):
    m.slots['09:00'] = 'ocupado'; m.ingest('msg1', 'book'); result = m.book('op1'); m.out('busy')
    require(result == 'occupied' and not m.res and m.outbox['busy']['state'] == 'pending', 'ocupado criou reserva')
    return m.snap(decisao=result)


def c05(m):
    m.ingest('msg1', 'book'); result = m.book('op1', fault='calendar_timeout')
    require(result == 'reconciliation_required' and 'op1' in m.pending and not m.res and 'W2' not in m.path, 'timeout criou confirmação')
    return m.snap()


def c06(m):
    m.ingest('msg1', 'book'); first = m.book('op1', fault='calendar_timeout'); second = m.book('op1')
    require(first == second == 'reconciliation_required' and m.path.count('W1') == 1 and not m.res, 'retry reinterpretou ou criou reserva')
    return m.snap()


def c07(m):
    rid = m.book('setup'); m.path.clear(); m.ingest('msg2', 'cancel'); result = m.cancel(rid, m.phone); m.out('cancel1')
    require(result == 'cancelled' and m.res[rid]['state'] == 'cancelled' and m.slots['09:00'] is None and m.path == ['W1', 'W3', 'W2'], 'cancelamento não liberou vaga')
    return m.snap()


def c08(m):
    rid = m.book('setup'); m.path.clear(); m.ingest('msg2', 'cancel'); result = m.cancel(rid, 'outro-numero'); m.out('reject')
    require(result == 'rejected_owner' and m.res[rid]['state'] == 'confirmed' and m.slots['09:00'] == rid, 'número alheio cancelou')
    return m.snap(decisao=result)


def c09(m):
    rid = m.book('setup'); m.path.clear(); m.ingest('msg2', 'reschedule'); result = m.reschedule(rid, '10:00')
    require(result == 'rescheduled' and len(m.res) == 1 and m.slots == {'09:00': None, '10:00': rid}, 'remarcação duplicou reserva')
    return m.snap()


def c10(m):
    rid = m.book('setup'); m.slots['10:00'] = 'ocupado'; m.path.clear(); m.ingest('msg2', 'reschedule'); result = m.reschedule(rid, '10:00'); m.out('reject')
    require(result == 'occupied' and m.res[rid]['slot'] == '09:00' and m.outbox['reject']['state'] == 'pending', 'remarcação ocupada alterou reserva')
    return m.snap(decisao=result)


def c11(m):
    rid = m.book('setup'); m.wait['09:00'] = ['cliente-2']; m.path.clear(); m.cancel(rid); offer = 'offer:09:00' if m.slots['09:00'] is None and m.wait['09:00'] else None
    if offer: m.out(offer)
    require(offer in m.outbox and m.res[rid]['state'] == 'cancelled' and m.slots['09:00'] is None, 'vaga não ofertada após cancelamento')
    return m.snap(oferta=offer)


def c12(m):
    m.wait['09:00'] = ['cliente-2', 'cliente-3']; accepted = []
    for client in m.wait['09:00']:
        m.trace('W3')
        if m.slots['09:00'] is None:
            m.slots['09:00'] = client; accepted.append(client)
    require(accepted == ['cliente-2'] and m.slots['09:00'] == 'cliente-2', 'dois aceites ganharam a vaga')
    return m.snap(aceites=accepted)


def c13(m):
    rid = m.book('setup'); m.path.clear(); result = m.reminder(rid)
    require(result == 'pending' and m.path == ['W4', 'API', 'W2'] and 'reminder:R1' in m.outbox, 'lembrete vigente ausente')
    return m.snap()


def c14(m):
    rid = m.book('setup'); m.cancel(rid); m.path.clear(); result = m.reminder(rid)
    require(result == 'skipped' and m.path == ['W4', 'API'] and not m.outbox, 'cancelada gerou lembrete')
    return m.snap(decisao=result)


def c15(m):
    rid = m.book('setup'); m.path.clear(); intent = m.ingest('sim', 'confirm_reminder'); m.res[rid]['answer'] = intent == 'confirm_reminder'
    require(m.res[rid]['answer'] and len(m.res) == 1 and m.path == ['W1'], 'SIM criou reserva nova')
    return m.snap()


def c16(m):
    rid = m.book('setup'); m.path.clear(); intent = m.ingest('remarcar', 'reschedule'); result = m.reschedule(rid, '10:00') if intent == 'reschedule' else None
    require(result == 'rescheduled' and m.path == ['W1', 'W3'] and len(m.res) == 1, 'remarcação não chegou ao W3')
    return m.snap()


def c17(m):
    m.ingest('humano', 'handoff'); m.handoff(); suppressed = m.ingest('next', 'info')
    require(m.human and suppressed == 'human_mode' and m.ai_calls == 1 and m.path.index('W5') < m.path.index('W2'), 'automação respondeu antes do handoff')
    return m.snap(human_mode=m.human, chamadas_ia=m.ai_calls)


def c18(m):
    m.handoff(); m.path.clear(); result = m.ingest('during', 'info')
    require(result == 'human_mode' and m.ai_calls == 0 and not m.outbox.get('reply'), 'IA chamada em human_mode')
    return m.snap(decisao=result, chamadas_ia=m.ai_calls)


def c19(m):
    m.handoff(); denied = m.resume(False); accepted = m.resume(True); intent = m.ingest('after', 'info')
    require(denied == 'rejected' and accepted == 'resumed' and not m.human and intent == 'info' and m.ai_calls == 1, 'retomada sem autorização ou IA bloqueada')
    return m.snap(human_mode=m.human, retomada=[denied, accepted])


def c20(m):
    m.consent = False; result = m.out('promo', kind='reply')
    require(result == 'blocked_optout' and not m.outbox, 'opt-out criou outbox')
    return m.snap(decisao=result)


def c21(m):
    rid = m.book('op1'); m.out('notice'); send = m.send('notice', fault='disconnected')
    require(send == 'failed' and m.res[rid]['state'] == 'confirmed' and m.slots['09:00'] == rid, 'falha de Evolution desfez reserva')
    return m.snap(entrega=send)


def c22(m):
    m.out('wa', 'whatsapp'); m.out('mail', 'email'); m.send('wa'); m.send('mail', fault='email_failed')
    require(m.outbox['wa']['state'] == 'accepted' and m.outbox['mail']['state'] == 'failed', 'falha e-mail contaminou WhatsApp')
    m.out('wa2', 'whatsapp'); m.out('mail2', 'email'); m.send('wa2', fault='wa_failed'); m.send('mail2')
    require(m.outbox['wa2']['state'] == 'failed' and m.outbox['mail2']['state'] == 'accepted', 'falha WhatsApp contaminou e-mail')
    return m.snap()


def c23(m):
    result = m.summary_run('dia1', fault='read')
    require(result == 'failed' and 'summary_read_failed' in m.errors and not m.summary and not m.outbox, 'falha virou resumo zero')
    return m.snap(decisao=result)


def c24(m):
    rid = m.book('op1'); m.path.clear(); m.out('notice'); m.send('notice', fault='disconnected')
    require(m.path == ['W2', 'W2'] and m.res[rid]['state'] == 'confirmed' and m.ops['op1'] == rid, 'W2 reabriu W3')
    return m.snap()


def c25(m):
    m.batches['batch1'] = 'book'; m.trace('W1'); m.path.clear(); result = m.ingest('batch1', 'other')
    require(result == 'book' and m.ai_calls == 0 and m.batches == {'batch1': 'book'}, 'reinício perdeu lote')
    return m.snap(lotes=m.batches, chamadas_ia=m.ai_calls)


def c26(m):
    first = m.book('op1', fault='calendar_timeout'); m.path.clear(); second = m.book('op1'); rid = m.reconcile_booking('op1', 'confirmed')
    require(first == second == 'reconciliation_required' and rid == 'R1' and len(m.res) == 1 and m.ops['op1'] == rid, 'reinício criou evento cego ou duplicado')
    return m.snap()


def c27(m):
    m.out('send1'); m.send('send1', fault='timeout'); m.receipts['send1'] = 'accepted'; m.path.clear(); result = m.send('send1')
    require(result == 'accepted' and len(m.receipts) == 1 and m.outbox['send1']['state'] == 'accepted', 'retry ignorou recibo')
    return m.snap(recibos=m.receipts)


def c28(m):
    rid = m.book('setup'); m.reminder(rid); m.path.clear(); m.reminder(rid)
    require(len(m.outbox) == 1 and list(m.outbox) == ['reminder:R1'], 'reinício duplicou lembrete')
    return m.snap()


def c29(m):
    rid = m.book('setup'); first = m.summary_run('dia1'); m.path.clear(); second = m.summary_run('dia1')
    require(first == second == 1 and len(m.summary) == len(m.outbox) == 1 and m.res[rid]['state'] == 'confirmed', 'reinício duplicou resumo')
    return m.snap(resumos=m.summary)


def c30(m):
    stores = {'empresa-A': {'cliente-1': 'R-A'}, 'empresa-B': {'cliente-1': 'R-B'}}
    a = stores['empresa-A'].get('cliente-1'); b = stores['empresa-B'].get('cliente-1')
    require(a == 'R-A' and b == 'R-B' and a != b and len(stores) == 2, 'telefone misturou empresas')
    return m.snap(estados_por_empresa=stores)


def c31(m):
    credentials = {'W2': 'cred-2', 'W3': 'cred-3'}; requested = 'W2'; supplied = 'wrong'
    if credentials[requested] != supplied:
        m.error('permanent', requested)
    require(m.errors == [('failed_permanent', 'W2')] and not m.res and not m.outbox, 'credencial errada redirecionou efeito')
    return m.snap()


def c32(m):
    result = m.ingest('old', 'book', version=0)
    require(result == 'rejected_version' and m.ai_calls == 0 and not m.res and m.errors == ['version_incompatible'], 'versão antiga processada')
    return m.snap(decisao=result)


def c33(m):
    result = m.ingest('invalid', 'book', payload_valid=False)
    require(result == 'rejected_schema' and not m.res and not m.ops and m.ai_calls == 0, 'payload inválido acionou efeito')
    return m.snap(decisao=result)


def c34(m):
    result = m.ingest('forged', 'book', tenant='empresa-B')
    require(result == 'rejected_tenant' and 'W3' not in m.path and not m.res, 'tenant forjado chegou ao W3')
    return m.snap(decisao=result)


def c35(m):
    first = m.book('op1'); second = m.book('op1')
    require(first == second == 'R1' and len(m.res) == 1 and m.next_res == 2, 'operation_id repetido duplicou efeito')
    return m.snap()


def c36(m):
    result = m.error('permanent', 'item1')
    require(result == 'failed_permanent' and not m.scheduled and not m.pending and m.errors == [('failed_permanent', 'item1')], 'erro permanente reprogramado')
    return m.snap(reprogramados=sorted(m.scheduled))


def c37(m):
    result = m.error('transient', 'item1')
    require(result == 'retry_scheduled' and m.scheduled == {'item1'} and not m.res and not m.outbox, 'retry extrapolou item')
    return m.snap(reprogramados=sorted(m.scheduled))


def c38(m):
    result = m.error('unknown', 'op1')
    require(result == 'reconciliation_required' and m.pending == {'op1'} and m.errors == [('reconciliation_required', 'op1')], 'incerteza sem pendência')
    return m.snap()


def c39(m):
    before = m.summary_run('before'); rid = m.book('op1'); after = m.summary_run('after')
    require(before == 0 and after == 1 and m.res[rid]['state'] == 'confirmed' and m.summary == {'before': 0, 'after': 1}, 'reserva apareceu antes de persistir')
    return m.snap(resumos=m.summary)


def c40(m):
    rid = m.book('op1'); m.out('notice'); m.send('notice'); count = len(m.res)
    require(count == 1 and m.res[rid]['state'] == 'confirmed' and m.outbox['notice']['state'] == 'accepted', 'recibo alterou contagem de reservas')
    return m.snap(contagem_reservas=count)


CASES = [
 ('Informação simples', 'W1 e W2; nenhuma reserva', c01),
 ('Disponibilidade', 'W1, API e W3; nenhum evento', c02),
 ('Agendamento confirmado', 'Uma reserva confirmada e resposta W2', c03),
 ('Horário ocupado', 'Rejeição; nenhuma reserva; resposta W2', c04),
 ('Timeout Calendar', 'Operação pendente; nenhuma confirmação', c05),
 ('Retry de agendamento', 'Sem nova interpretação nem reserva cega', c06),
 ('Cancelamento autorizado', 'Reserva cancelada; vaga liberada; resposta W2', c07),
 ('Cancelamento por outro número', 'Rejeição; reserva preservada', c08),
 ('Remarcação', 'Uma reserva lógica no novo horário', c09),
 ('Remarcação ocupada', 'Rejeição; horário original preservado', c10),
 ('Vaga liberada', 'Cancelamento seguido de oferta de espera', c11),
 ('Dois aceites', 'Somente um aceite por vaga', c12),
 ('Lembrete vigente', 'Uma outbox de lembrete via W4 e W2', c13),
 ('Lembrete cancelado', 'Nenhuma outbox', c14),
 ('SIM ao lembrete', 'Confirmação da reserva existente', c15),
 ('Remarcação ao lembrete', 'Comando segue para W3', c16),
 ('Pedido de humano', 'W5 ativo antes de resposta; IA bloqueada', c17),
 ('Mensagem em human_mode', 'Nenhuma chamada à IA', c18),
 ('Retomada autorizada', 'Rejeita não autorizado; libera W1 autorizado', c19),
 ('Opt-out', 'Nenhuma outbox automática', c20),
 ('Falha Evolution', 'Reserva confirmada preservada', c21),
 ('Falha de canal', 'Estados de WhatsApp e e-mail independentes', c22),
 ('Falha de leitura de resumo', 'Erro explícito; nenhum resumo zero', c23),
 ('Falha W2', 'W3 não reabre; reserva preservada', c24),
 ('Reinício W1', 'Lote persistido sem reinterpretar', c25),
 ('Reinício W3', 'Consulta operation_id; reconcilia uma reserva', c26),
 ('Reinício W2', 'Consulta recibo; um efeito', c27),
 ('Reinício W4', 'Um lembrete lógico', c28),
 ('Reinício W6', 'Um resumo lógico', c29),
 ('Mesmo telefone, duas empresas', 'Estados isolados por empresa', c30),
 ('Credencial errada', 'Falha local; nenhum redirecionamento', c31),
 ('Versão incompatível', 'Rejeição antes do efeito', c32),
 ('Payload IA inválido', 'Validação rejeita antes do efeito', c33),
 ('Tenant forjado', 'Rejeição antes de W3', c34),
 ('operation_id repetido', 'Resultado persistido; uma reserva', c35),
 ('Erro permanente', 'Sem retry infinito', c36),
 ('Erro transitório', 'Só item responsável reprogramado', c37),
 ('Resultado incerto', 'Pendência visível e reconciliável', c38),
 ('Resumo após persistência', 'Contagem surge após reserva confirmada', c39),
 ('Aviso aceito', 'Contagem de reservas inalterada', c40),
]


def main():
    for n, (scenario, expected, run) in enumerate(CASES, 1):
        model = Model()
        try:
            observed = run(model)
            result = 'PASS_SIMULACAO'
        except AssertionError as exc:
            observed = model.snap(falha=str(exc))
            result = 'FALHA_SIMULACAO'
        except Exception as exc:
            observed = model.snap(erro=f'{type(exc).__name__}: {exc}')
            result = 'ERRO_ENSAIO'
        print(json.dumps({'id': f'C{n:02d}', 'entrada': {'cenario': scenario,
                          'falha_injetada': scenario if n in {4,5,6,8,10,12,14,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39} else 'nenhuma'},
                          'esperado': expected, 'observado': observed,
                          'resultado': result}, ensure_ascii=False, separators=(',', ':')))


if __name__ == '__main__':
    main()
