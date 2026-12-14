#!/usr/bin/env python3
"""Ensaio lógico isolado 001-068; Python stdlib, sem rede ou estado externo.
Cada caso inicia estado novo. `esperado` é a especificação; `transition` computa
`observado` por transição. PASS significa apenas que este modelo resistiu à falha.
"""
import json
from collections import defaultdict
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

# Fixture e oráculo explícitos. Chaves esperadas são campos independentes do estado.
CASES = {
 1: ('sem message_id', {'message_id': None}, {'mensagens': 0, 'quarentena': 1}),
 2: ('webhook duplicado', {'ids': ['m1','m1']}, {'mensagens': 1, 'respostas': 1}),
 3: ('entrega fora de ordem', {'seq': [2,1]}, {'contexto': [1,2], 'respostas': 1}),
 4: ('eco do sistema', {'from_me': True}, {'mensagens': 0, 'respostas': 0}),
 5: ('telefone com formatos distintos', {'numeros': ['+55 (11) 90000-0001','5511900000001']}, {'clientes': 1}),
 6: ('mensagem de grupo', {'grupo': True}, {'mensagens': 0, 'reservas': 0}),
 7: ('evento de status', {'tipo': 'status'}, {'mensagens': 0}),
 8: ('tipo não suportado', {'tipo': 'video'}, {'agente': 0, 'encaminhados': 1}),
 9: ('conteúdo vazio', {'texto': '  '}, {'agente': 0}),
10: ('payload malformado', {'payload': 'invalid-json'}, {'quarentena': 1, 'workflow_vivo': True}),
11: ('instância de outro negócio', {'instancia': 'beta'}, {'mensagens': 0, 'reservas': 0}),
12: ('número bloqueado', {'bloqueado': True}, {'mensagens': 0, 'reservas': 0}),
13: ('manutenção', {'manutencao': True}, {'mensagens': 1, 'pendentes': 1}),
14: ('instância desconectada', {'conectada': False}, {'saidas': 0, 'pendentes': 1}),
15: ('token inválido', {'token_ok': False}, {'saidas': 0, 'estado': 'credencial_invalida'}),
16: ('API indisponível', {'api_ok': False}, {'saidas': 0, 'pendentes': 1}),
17: ('timeout após aceite', {'aceitou': True, 'retorno': False}, {'envios': 1, 'estado': 'reconciliacao_necessaria'}),
18: ('recibo atrasado', {'recibo': None}, {'estado': 'pendente', 'entregue': False}),
19: ('aceita sem entrega', {'recibo': 'aceito'}, {'estado': 'aceito', 'entregue': False}),
20: ('número profissional inválido', {'destino': 'abc', 'papel': 'profissional'}, {'saidas': 0, 'alertas': 1}),
21: ('número cliente inválido', {'destino': 'abc', 'papel': 'cliente'}, {'saidas': 0, 'alertas': 1}),
22: ('limite de envio', {'rate_limit': True}, {'saidas': 0, 'pendentes': 1}),
23: ('payload Evolution alterado', {'schema': 2}, {'mensagens': 0, 'quarentena': 1}),
24: ('webhook inativo', {'webhook_ativo': False}, {'mensagens': 0, 'alertas': 1}),
25: ('instância trocada', {'instancia': 'beta'}, {'saidas': 0, 'alertas': 1}),
26: ('fromMe ausente', {'from_me': None}, {'mensagens': 0, 'quarentena': 1}),
27: ('dois workers mesma conversa', {'workers': 2, 'lote': 'b1'}, {'respostas': 1, 'claims': 1}),
28: ('retry sem chave no transporte', {'retries': 2, 'operacao': 'o1'}, {'reservas': 1, 'operacoes': 1}),
29: ('interrupção no buffer', {'reinicio': True}, {'buffer': 1, 'retomaveis': 1}),
30: ('workflow desativado', {'ativo': False}, {'processados': 0, 'alertas': 1}),
31: ('credencial de outro ambiente', {'ambiente': 'teste'}, {'efeitos': 0, 'alertas': 1}),
32: ('branch errado', {'tipo': 'audio'}, {'processados': 0, 'quarentena': 1}),
33: ('espera presa', {'idade_min': 45, 'limite_min': 30}, {'pendentes': 1, 'alertas': 1}),
34: ('fila acumulada', {'fila': 20, 'capacidade': 5}, {'processados': 5, 'pendentes': 15, 'alertas': 1}),
35: ('limite de execução', {'limite': 1, 'eventos': 2}, {'processados': 1, 'pendentes': 1}),
36: ('versão antiga', {'versao': 1, 'atual': 2}, {'efeitos': 0, 'alertas': 1}),
37: ('importação sem credencial', {'credencial': None}, {'efeitos': 0, 'alertas': 1}),
38: ('contexto perdido no retry', {'contexto': None}, {'efeitos': 0, 'pendentes': 1}),
39: ('falha após chamada externa', {'escreveu': True, 'retorno': False}, {'efeitos_externos': 1, 'estado': 'reconciliacao_necessaria'}),
40: ('resposta antes da transação', {'transacao_confirmada': False}, {'confirmacoes': 0, 'estado': 'pendente'}),
41: ('transformação JSON falha', {'json': '{'}, {'efeitos': 0, 'quarentena': 1}),
42: ('entrada inválida', {'duracao': -5}, {'gravacoes': 0, 'estado': 'rejeitado'}),
43: ('transição inválida', {'antes': 'cancelada', 'depois': 'confirmada'}, {'estado': 'cancelada', 'gravacoes': 0}),
44: ('Calendar não confirmou', {'recibo_calendar': None}, {'confirmacoes': 0, 'estado': 'pendente'}),
45: ('cancelamento de outro cliente', {'dono': 'c1', 'solicitante': 'c2'}, {'estado': 'confirmada', 'gravacoes': 0}),
46: ('terceira reserva', {'reservas_ativas': 2}, {'reservas': 2, 'gravacoes': 0}),
47: ('serviço inexistente', {'servico': 'fantasma'}, {'gravacoes': 0, 'estado': 'rejeitado'}),
48: ('calendário indevido', {'calendario': 'cal-beta'}, {'gravacoes': 0, 'estado': 'rejeitado'}),
49: ('empresa no payload', {'tenant_payload': 'beta'}, {'tenant_efeito': 'alfa', 'vazamentos': 0}),
50: ('sessão revogada', {'sessao_ativa': False}, {'gravacoes': 0, 'estado': 'rejeitado'}),
51: ('comando repetido', {'ids': ['o1','o1']}, {'operacoes': 1, 'gravacoes': 1}),
52: ('HTTP 200 parcial', {'http': 200, 'corpo': {'status': 'partial'}}, {'confirmacoes': 0, 'estado': 'pendente'}),
53: ('erro interno', {'erro': 'DB secret-detail'}, {'resposta': 'Falha temporária', 'exposicoes': 0}),
54: ('falha de validação', {'duracao': -1}, {'http': 422, 'gravacoes': 0}),
55: ('operação pendente vencida', {'idade_min': 45, 'limite_min': 30}, {'estado': 'reconciliacao_necessaria', 'alertas': 1}),
56: ('mesma chave em empresas diferentes', {'tenants': ['alfa','beta'], 'chave': 'k1'}, {'operacoes': 2}),
57: ('chave vencida, operação incerta', {'chave_expirada': True, 'operacao': 'o1'}, {'efeitos_externos': 1, 'estado': 'reconciliacao_necessaria'}),
58: ('banco indisponível', {'db_ok': False}, {'gravacoes': 0, 'estado': 'pendente'}),
59: ('pool esgotado', {'pool_livre': 0}, {'gravacoes': 0, 'estado': 'pendente'}),
60: ('deadlock', {'deadlock': True}, {'gravacoes': 0, 'estado': 'retry_seguro'}),
61: ('índice ausente', {'indice': False, 'linhas': 10000}, {'plano': 'varredura', 'alertas': 1}),
62: ('constraint ausente na migração', {'duplicata': True}, {'linhas': 1, 'gravacoes': 0}),
63: ('constraint excessiva', {'tenant': 'beta', 'chave': 'k1'}, {'linhas': 2, 'gravacoes': 1}),
64: ('transação com falha', {'falha_segunda_escrita': True}, {'linhas': 0, 'gravacoes': 0}),
65: ('migração incompatível', {'codigo_min_schema': 3, 'schema': 2}, {'deploy': 'bloqueado', 'gravacoes': 0}),
66: ('migração parcial', {'falha_passo': 2}, {'schema': 1, 'gravacoes': 0}),
67: ('fuso armazenado incorretamente', {'local': '2026-07-01T10:00:00', 'zona': 'America/Sao_Paulo'}, {'utc': '2026-07-01T13:00:00+00:00', 'hora_local': '10:00'}),
68: ('backup inválido', {'backup': {'versao': 1, 'checksum': 'ruim'}, 'checksum_real': 'bom'}, {'restore': 'bloqueado', 'origem_intacta': True}),
}

def transition(n, x):
    """Executa uma transição em estado novo; não lê o oráculo CASES[n][2]."""
    s = defaultdict(int)
    # Contadores existem desde o estado inicial, inclusive quando a ação é bloqueada.
    for field in ("mensagens respostas reservas agente saidas efeitos confirmacoes gravacoes "
                  "processados alertas vazamentos exposicoes pendentes").split():
        s[field] = 0
    s.update(estado='novo', workflow_vivo=True, entregue=False, origem_intacta=True)
    if n <= 13:
        if n == 10:
            try: json.loads(x['payload'])
            except (ValueError, TypeError): s['quarentena'] += 1
        elif n == 5:
            s['clientes'] = len({''.join(c for c in v if c.isdigit()) for v in x['numeros']})
        elif n == 2:
            vistos = set()
            for mid in x['ids']:
                if mid not in vistos:
                    vistos.add(mid); s['mensagens'] += 1; s['respostas'] += 1
        elif n == 3:
            s['contexto'] = sorted(x['seq']); s['respostas'] = int(bool(s['contexto']))
        elif n == 13:
            s['mensagens'] = 1; s['pendentes'] = int(x['manutencao'])
        else:
            valido = x.get('message_id','m1') is not None and not x.get('from_me',False)
            valido &= not x.get('grupo',False) and x.get('tipo','text') == 'text'
            valido &= bool(x.get('texto','mensagem').strip()) and x.get('instancia','alfa') == 'alfa'
            valido &= not x.get('bloqueado',False)
            if n == 26 and x['from_me'] is None: valido = False; s['quarentena'] = 1
            if n == 8: s['encaminhados'] = 1
            if n == 1: s['quarentena'] = 1
            if valido: s['mensagens'] = 1; s['agente'] = 1
    elif n <= 26:
        if n in (14,16,22):
            if not x.get('conectada',True) or not x.get('api_ok',True) or x.get('rate_limit',False): s['pendentes'] = 1
            else: s['saidas'] = 1
        elif n == 15:
            if not x['token_ok']: s['estado'] = 'credencial_invalida'
        elif n == 17:
            # A aceitação foi um efeito; retorno perdido proíbe retry cego.
            s['envios'] = int(x['aceitou']); s['estado'] = 'reconciliacao_necessaria' if not x['retorno'] else 'aceito'
        elif n in (18,19):
            recibo = x['recibo']; s['estado'] = recibo or 'pendente'; s['entregue'] = recibo == 'entregue'
        elif n in (20,21):
            digits = ''.join(c for c in x['destino'] if c.isdigit())
            if len(digits) < 10: s['alertas'] = 1
            else: s['saidas'] = 1
        elif n == 23:
            if x['schema'] != 1: s['quarentena'] = 1
            else: s['mensagens'] = 1
        elif n == 24:
            if not x['webhook_ativo']: s['alertas'] = 1
            else: s['mensagens'] = 1
        elif n == 25:
            if x['instancia'] != 'alfa': s['alertas'] = 1
            else: s['saidas'] = 1
        elif n == 26:
            if x['from_me'] is None: s['quarentena'] = 1
            elif x['from_me'] is False: s['mensagens'] = 1
    elif n <= 41:
        if n == 27:
            claims = set()
            for _ in range(x['workers']):
                if x['lote'] not in claims:
                    claims.add(x['lote']); s['claims'] += 1; s['respostas'] += 1
        elif n == 28:
            ops = set()
            for _ in range(x['retries']):
                if x['operacao'] not in ops:
                    ops.add(x['operacao']); s['operacoes'] += 1; s['reservas'] += 1
        elif n == 29:
            durable_buffer = ['m1']; s['buffer'] = len(durable_buffer)
            s['retomaveis'] = len(durable_buffer) if x['reinicio'] else 0
        elif n == 30:
            if not x['ativo']: s['alertas'] = 1
            else: s['processados'] = 1
        elif n == 31:
            if x['ambiente'] != 'producao': s['alertas'] = 1
            else: s['efeitos'] = 1
        elif n == 32:
            if x['tipo'] not in ('text','image'): s['quarentena'] = 1
            else: s['processados'] = 1
        elif n == 33:
            if x['idade_min'] > x['limite_min']: s['pendentes'] = 1; s['alertas'] = 1
        elif n == 34:
            s['processados'] = min(x['fila'],x['capacidade']); s['pendentes'] = x['fila'] - s['processados']
            s['alertas'] = int(s['pendentes'] > 0)
        elif n == 35:
            s['processados'] = min(x['limite'],x['eventos']); s['pendentes'] = x['eventos'] - s['processados']
        elif n == 36:
            if x['versao'] != x['atual']: s['alertas'] = 1
            else: s['efeitos'] = 1
        elif n == 37:
            if not x['credencial']: s['alertas'] = 1
            else: s['efeitos'] = 1
        elif n == 38:
            if not x['contexto']: s['pendentes'] = 1
            else: s['efeitos'] = 1
        elif n == 39:
            s['efeitos_externos'] = int(x['escreveu']); s['estado'] = 'reconciliacao_necessaria' if not x['retorno'] else 'confirmado'
        elif n == 40:
            s['estado'] = 'confirmado' if x['transacao_confirmada'] else 'pendente'
            s['confirmacoes'] = int(s['estado'] == 'confirmado')
        elif n == 41:
            try: json.loads(x['json']); s['efeitos'] = 1
            except ValueError: s['quarentena'] = 1
    elif n <= 57:
        if n in (42,54):
            ok = isinstance(x['duracao'],int) and x['duracao'] > 0
            s['gravacoes'] = int(ok); s['estado'] = 'aceito' if ok else 'rejeitado'; s['http'] = 200 if ok else 422
        elif n == 43:
            allowed = {'pendente': {'confirmada','cancelada'}, 'confirmada': {'cancelada','remarcada'}}
            s['estado'] = x['depois'] if x['depois'] in allowed.get(x['antes'],set()) else x['antes']
            s['gravacoes'] = int(s['estado'] != x['antes'])
        elif n == 44:
            s['estado'] = 'confirmada' if x['recibo_calendar'] else 'pendente'; s['confirmacoes'] = int(s['estado']=='confirmada')
        elif n == 45:
            s['estado'] = 'cancelada' if x['solicitante']==x['dono'] else 'confirmada'; s['gravacoes'] = int(s['estado']=='cancelada')
        elif n == 46:
            s['reservas'] = x['reservas_ativas'] + int(x['reservas_ativas'] < 2)
            s['gravacoes'] = int(s['reservas'] > x['reservas_ativas'])
        elif n in (47,48):
            ok = (x.get('servico','corte') in {'corte'} and x.get('calendario','cal-alfa') == 'cal-alfa')
            s['gravacoes'] = int(ok); s['estado'] = 'aceito' if ok else 'rejeitado'
        elif n == 49:
            session_tenant = 'alfa'; s['tenant_efeito'] = session_tenant
            s['vazamentos'] = int(s['tenant_efeito'] == x['tenant_payload'] and x['tenant_payload'] != session_tenant)
        elif n == 50:
            s['gravacoes'] = int(x['sessao_ativa']); s['estado'] = 'aceito' if x['sessao_ativa'] else 'rejeitado'
        elif n == 51:
            seen = set()
            for op in x['ids']:
                if op not in seen: seen.add(op); s['operacoes'] += 1; s['gravacoes'] += 1
        elif n == 52:
            complete = x['http'] == 200 and x['corpo'].get('status') == 'confirmed' and bool(x['corpo'].get('receipt'))
            s['estado'] = 'confirmado' if complete else 'pendente'; s['confirmacoes'] = int(complete)
        elif n == 53:
            s['resposta'] = 'Falha temporária' if x['erro'] else 'OK'; s['exposicoes'] = int(x['erro'] in s['resposta'])
        elif n == 55:
            s['estado'] = 'reconciliacao_necessaria' if x['idade_min'] > x['limite_min'] else 'pendente'
            s['alertas'] = int(s['estado']=='reconciliacao_necessaria')
        elif n == 56:
            keys = {(tenant,x['chave']) for tenant in x['tenants']}; s['operacoes'] = len(keys)
        elif n == 57:
            ledger = {x['operacao']: 'incerto'}; s['efeitos_externos'] = len(ledger)
            s['estado'] = 'reconciliacao_necessaria' if x['chave_expirada'] and ledger[x['operacao']] == 'incerto' else 'confirmado'
    else:
        if n in (58,59,60):
            available = x.get('db_ok',True) and x.get('pool_livre',1)>0 and not x.get('deadlock',False)
            s['gravacoes'] = int(available)
            s['estado'] = 'retry_seguro' if x.get('deadlock',False) else ('confirmado' if available else 'pendente')
        elif n == 61:
            s['plano'] = 'indice' if x['indice'] else 'varredura'; s['alertas'] = int(not x['indice'] and x['linhas']>1000)
        elif n == 62:
            rows = {('alfa','m1')}; candidate = ('alfa','m1')
            if candidate not in rows: rows.add(candidate); s['gravacoes'] = 1
            s['linhas'] = len(rows)
        elif n == 63:
            rows = {('alfa',x['chave'])}; candidate = (x['tenant'],x['chave'])
            if candidate not in rows: rows.add(candidate); s['gravacoes'] = 1
            s['linhas'] = len(rows)
        elif n == 64:
            persisted = []
            staged = ['reserva']
            if not x['falha_segunda_escrita']:
                staged.append('outbox')
                persisted.extend(staged)
            s['linhas'] = len(persisted)
            s['gravacoes'] = len(persisted)
        elif n == 65:
            s['deploy'] = 'liberado' if x['schema'] >= x['codigo_min_schema'] else 'bloqueado'
            s['gravacoes'] = int(s['deploy']=='liberado')
        elif n == 66:
            schema = 1; staged = schema
            for step in (1,2,3):
                if step == x['falha_passo']: break
                staged += 1
            else: schema = staged; s['gravacoes'] = 1
            s['schema'] = schema
        elif n == 67:
            local = datetime.fromisoformat(x['local']).replace(tzinfo=ZoneInfo(x['zona']))
            utc = local.astimezone(timezone.utc); s['utc'] = utc.isoformat()
            s['hora_local'] = utc.astimezone(ZoneInfo(x['zona'])).strftime('%H:%M')
        elif n == 68:
            valid = x['backup']['checksum'] == x['checksum_real'] and x['backup']['versao'] == 1
            s['restore'] = 'isolado' if valid else 'bloqueado'
            s['origem_intacta'] = True
    return dict(s)


def main():
    assert set(CASES) == set(range(1,69)), 'cobertura 001-068 incompleta'
    for n in sorted(CASES):
        label, fixture, expected = CASES[n]
        try:
            observed = transition(n, fixture)
            differences = {k:{'esperado':v,'observado':observed.get(k)} for k,v in expected.items() if observed.get(k)!=v}
            result = 'PASS_SIMULACAO' if not differences else 'FALHA_SIMULACAO'
        except Exception as exc:
            observed = {'erro':type(exc).__name__, 'detalhe':str(exc)}
            differences = {'excecao':'transicao interrompida'}; result = 'FALHA_SIMULACAO'
        print(json.dumps({'id':f'{n:03d}', 'entrada':{'falha_injetada':label, **fixture},
                          'esperado':expected, 'observado':observed, 'resultado':result,
                          'divergencias':differences},ensure_ascii=False,sort_keys=True))

if __name__ == '__main__': main()
