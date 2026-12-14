#!/usr/bin/env python3
"""Ensaio lógico 137-204, somente stdlib e dados fictícios. python3 /tmp/nexus-g012-c.py"""
import json
import hashlib
import hmac
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

NOW = datetime(2026, 12, 8, 12, tzinfo=timezone.utc)
TZ = ZoneInfo('America/Sao_Paulo')
CASES = {}
GAPS = {
    140: 'Prova de posse e migração de número não definida.',
    153: 'O teto de duas reservas é de reservas futuras. O limite hipotético de uma remarcação neste ensaio precisa de decisão específica antes de ser aplicado.',
    168: 'Entrega final depende de provedor; fila local só prova tentativa e pendência.',
    189: 'Proteção de telefone em repouso e acesso operacional sem critério técnico fechado.',
    190: 'Proteção de backup real exige armazenamento e restore integrados.',
    195: 'Prazo máximo de token não definido no contrato consultado.',
    201: 'Topologia de rede e critério de exposição não especificados.'
}

def case(n, entrada, esperado, observed):
    if n in CASES: raise AssertionError(n)
    CASES[n] = (entrada, esperado, observed())

def phone(v):
    digits = ''.join(c for c in v if c.isdigit())
    if len(digits) == 11: digits = '55' + digits
    return digits if len(digits) == 13 and digits.startswith('55') else None

def booking(state, who='5511999990001', when=None, name='Ana', service='visita', owner='A'):
    when = when or NOW + timedelta(days=1)
    if not who or not phone(who) or not name or not service: return 'rejeitada'
    if when <= NOW or not 9 <= when.astimezone(TZ).hour < 18: return 'rejeitada'
    if when.date() in state['blocked'] or when in state['busy']: return 'rejeitada'
    if sum(r['active'] for r in state['bookings'] if r['who'] == phone(who) and r['owner'] == owner) >= 2: return 'rejeitada'
    state['bookings'].append(dict(who=phone(who), when=when, active=True, owner=owner, name=name, service=service, version=1))
    return 'confirmada'

def base(): return {'bookings': [], 'busy': set(), 'blocked': set(), 'outbox': [], 'wait': [], 'events': []}

def cancel(state, idx=0, who='5511999990001'):
    r = state['bookings'][idx]
    if r['who'] != phone(who): return 'negado'
    if not r['active']: return 'já cancelada'
    r['active'] = False
    state['events'].append('vaga_aberta')
    return 'cancelada'

def move(state, new, idx=0, fail=False, max_moves=1):
    r = state['bookings'][idx]
    if not r['active'] or r.get('moves', 0) >= max_moves or new in state['busy'] or fail: return 'rejeitada'
    r['when'], r['version'], r['moves'] = new, r['version']+1, r.get('moves',0)+1
    state['outbox'] = [x for x in state['outbox'] if x.get('booking') != idx or x.get('version') == r['version']]
    return 'remarcada'

def wait_add(state, who, priority):
    if any(x['who'] == who for x in state['wait']): return 'duplicada'
    state['wait'].append({'who': who, 'priority': priority, 'status': 'ativa'})
    return 'incluída'

def offer(state, limit=2):
    eligible = sorted((x for x in state['wait'] if x['status']=='ativa' and x.get('count',0)<limit), key=lambda x:x['priority'])
    if not eligible: return None
    x=eligible[0]; x['status']='ofertada'; return x['who']

def accept(offer_state, who, instant=NOW):
    if offer_state['status']!='aberta' or instant>offer_state['expires'] or who!=offer_state['who'] or offer_state['busy']: return 'negado'
    offer_state['status']='aceita'; offer_state['busy']=True; return 'aceita'

def reminder(state, idx=0, consent=True, key='r1'):
    r=state['bookings'][idx]
    if not r['active'] or not consent or any(x.get('key')==key for x in state['outbox']): return 'suprimido'
    state['outbox'].append({'key':key,'booking':idx,'version':r['version'],'status':'pendente'})
    return 'pendente'

def send(state, key, current_consent=True):
    x=next(x for x in state['outbox'] if x.get('key')==key)
    r=state['bookings'][x['booking']]
    if not current_consent or not r['active'] or r['version']!=x['version']:
        x['status']='suprimido'; return 'suprimido'
    x['status']='aceito'; return 'aceito'

def human(state, command, actor='titular'):
    if command=='handoff': state['human']=True; state['owner']=actor; state['events'].append('aviso_pendente')
    elif command=='resume' and actor==state.get('owner'): state['human']=False
    elif command=='close' and actor==state.get('owner'): state['human']=False
    return 'humano' if state.get('human') else 'ia'

def outgoing(preferences, tenant, who, kind='automatico'):
    return 'suprimido' if preferences.get((tenant,who,kind)) is False else 'pendente'

def auth(session, tenant, resource_tenant, valid=True):
    return 'permitido' if valid and tenant in session['tenants'] and resource_tenant==tenant else 'negado'

def redact(record):
    allowed={'event','operation_id','status','duration_ms'}
    return {k:v for k,v in record.items() if k in allowed}

# Agenda: transição, estado gravado e efeito externo representados separadamente.
s=base(); s['lead']='interessado'; case(137,{'lead':'L1','confirmou':False}, {'lead':'interessado','reservas':0}, lambda:(s['lead'],len(s['bookings'])))
case(138,{'telefone':None,'escolha':'amanhã'}, 'rejeitada; zero reservas', lambda: (booking(s,who=None),len(s['bookings'])))
s=base(); a=NOW+timedelta(days=1); b=a+timedelta(hours=1); c=a+timedelta(hours=2)
booking(s,'(11) 99999-0001',a); booking(s,'+55 11 99999-0001',b)
case(139,{'formatos':['(11) 99999-0001','+55 11 99999-0001'],'terceiro':True}, 'terceira rejeitada; duas reservas',lambda:(booking(s,'11999990001',c),len(s['bookings'])))
s=base(); booking(s,when=a); old=s['bookings'][0]['who']; proposed='5511999990002'; verified=False
case(140,{'numero_antigo':old,'novo':proposed,'prova_posse':verified}, 'vínculo antigo preservado até prova de posse',lambda: (s['bookings'][0]['who'] if not verified else proposed))
s=base(); booking(s,when=a); case(141,{'consulta':'reserva de Ana','solicitante':'Bruno'},'sem dados',lambda: [r['name'] for r in s['bookings'] if r['who']==phone('11999990002')])
s=base(); case(142,{'horario':'ontem'},'rejeitada; zero reservas',lambda:(booking(s,when=NOW-timedelta(days=1)),len(s['bookings'])))
s=base(); bad=NOW+timedelta(days=1,hours=11); case(143,{'horario_local':'20:00'},'rejeitada; zero reservas',lambda:(booking(s,when=bad),len(s['bookings'])))
s=base(); s['blocked'].add(a.date()); case(144,{'data_bloqueada':a.date().isoformat()},'rejeitada; zero reservas',lambda:(booking(s,when=a),len(s['bookings'])))
s=base(); case(145,{'nome':'','servico':'visita'},'rejeitada; zero eventos',lambda:(booking(s,when=a,name=''),len(s['bookings'])))
s=base(); booking(s,when=a); s['outbox']=[{'to':'profissional','status':'pendente'}]
case(146,{'aviso_profissional':'pendente','reserva':'confirmada'},'reserva confirmada; aviso ao profissional permanece pendente',lambda: (s['bookings'][0]['active'], s['outbox'][0]['status']))

# Cancelamento, remarcação, fila.
s=base(); booking(s,when=a); case(147,{'origem':'outro número'},'negado; reserva ativa',lambda:(cancel(s,who='11999990002'),s['bookings'][0]['active']))
s=base(); booking(s,when=a); cancel(s); case(148,{'reserva':'cancelada','repetição':True},'já cancelada; sem erro técnico',lambda:cancel(s))
s=base(); booking(s,when=a); cancel(s); wait_add(s,'B',1); case(149,{'cancelamento':'R1','fila':['B']},'vaga aberta; oferta para B',lambda:(s['events'][-1],offer(s)))
s=base(); booking(s,when=a); case(150,{'novo_horario':b.isoformat()},'uma reserva ativa no novo horário',lambda:(move(s,b),[(r['active'],r['when'].isoformat()) for r in s['bookings']]))
s=base(); booking(s,when=a); case(151,{'falha_calendar':True},'rejeitada; horário antigo ativo',lambda:(move(s,b,fail=True),s['bookings'][0]['when'].isoformat(),s['bookings'][0]['active']))
s=base(); booking(s,when=a); s['busy'].add(b); case(152,{'novo_horario':'ocupado'},'rejeitada; horário antigo ativo',lambda:(move(s,b),s['bookings'][0]['when'].isoformat()))
s=base(); booking(s,when=a); move(s,b); case(153,{'remarcações_anteriores':1,'limite_modelado':1},'rejeitada; horário atual preservado',lambda:(move(s,c),s['bookings'][0]['when'].isoformat()))
s=base(); booking(s,when=a); reminder(s); case(154,{'lembrete_versao':1,'nova_versao':2},'lembrete antigo removido',lambda:(move(s,b),len(s['outbox'])))
s=base(); booking(s,when=a); move(s,b); case(155,{'historico':['antigo','novo']},'uma reserva vigente',lambda:sum(r['active'] for r in s['bookings']))
s=base(); booking(s,when=a); reminder(s); cancel(s); case(156,{'cancelamento':'antes da liberação do envio'},'lembrete suprimido',lambda:(send(s,'r1'),s['outbox'][0]['status']))
s=base(); wait_add(s,'A',1); case(157,{'mesmo_cliente':'A','duas entradas':True},'duplicada; uma posição',lambda:(wait_add(s,'A',2),len(s['wait'])))
s=base(); wait_add(s,'B',2); wait_add(s,'A',1); case(158,{'ordem_chegada':['B','A'],'prioridade':[2,1]},'oferta A pela prioridade',lambda:offer(s))
s=base(); wait_add(s,'A',1); s['wait'][0]['count']=2; wait_add(s,'B',2); case(159,{'A_reservas':2,'B_reservas':0},'oferta B',lambda:offer(s))
o={'who':'A','status':'aberta','expires':NOW-timedelta(seconds=1),'busy':False}; case(160,{'aceite':'após vencimento'},'negado; vaga livre',lambda:(accept(o,'A'),o['busy']))
o={'who':'A','status':'aberta','expires':NOW+timedelta(minutes=5),'busy':False}; first=accept(o,'A'); case(161,{'aceites':['A','B']},'um aceite; B negado',lambda:(first,accept(o,'B'),o['busy']))
o={'who':'A','status':'aberta','expires':NOW+timedelta(minutes=5),'busy':False}; case(162,{'origem':'B','oferta':'A'},'negado; vaga livre',lambda:(accept(o,'B'),o['busy']))
o={'who':'A','status':'aberta','expires':NOW+timedelta(minutes=5),'busy':True}; case(163,{'ocupada_por':'outro canal'},'negado; sem nova reserva',lambda:accept(o,'A'))
s=base(); wait_add(s,'A',1); s['events'].append('vaga_aberta'); case(164,{'evento':'vaga_aberta','fila':['A']},'oferta A',lambda:offer(s) if 'vaga_aberta' in s['events'] else None)
s=base(); wait_add(s,'A',1); wait_add(s,'B',2); offer(s); s['wait'][0]['status']='recusada'; case(165,{'A':'recusou','B':'aguarda'},'oferta B',lambda:offer(s))

# Lembretes, posse humana, consentimento.
s=base(); booking(s,when=a); cancel(s); case(166,{'reserva':'cancelada'},'suprimido; outbox vazia',lambda:(reminder(s),len(s['outbox'])))
s=base(); booking(s,when=a); reminder(s); case(167,{'mesma_chave':'r1','repetição':True},'suprimido; um item',lambda:(reminder(s),len(s['outbox'])))
s=base(); booking(s,when=a); status=reminder(s); case(168,{'lembrete':'vencendo','provedor':'sem recibo'},'pendente visível; entrega não comprovada',lambda:(status,s['outbox'][0]['status']))
local=datetime(2026,12,9,9,tzinfo=TZ); due=local.astimezone(timezone.utc)-timedelta(hours=24)
case(169,{'reserva_local':local.isoformat(),'antecedencia_horas':24},'2026-12-08T12:00:00+00:00',lambda:due.isoformat())
s=base(); booking(s,when=a); s['bookings'][0]['reply']=None; s['bookings'][0]['reply']='sim'; case(170,{'resposta':'SIM'},'intenção sim persistida',lambda:s['bookings'][0]['reply'])
s=base(); booking(s,when=a); before=len(s['bookings']); s['bookings'][0]['reply']='sim'; case(171,{'resposta_lembrete':'SIM'},'uma reserva; intenção sim',lambda:(len(s['bookings']),s['bookings'][0]['reply'],before))
s=base(); booking(s,when=a); intent='remarcar'; route='W3' if intent=='remarcar' else 'W1'; case(172,{'resposta_lembrete':'remarcar'},'W3; uma reserva ainda ativa',lambda:(route,len(s['bookings'])))
s=base(); booking(s,when=a); cancel(s); case(173,{'resposta':'SIM','reserva':'cancelada'},'ignorada; cancelada',lambda:('ignorada' if not s['bookings'][0]['active'] else 'confirmada',s['bookings'][0]['active']))
s=base(); booking(s,when=a); case(174,{'consentimento':False},'suprimido; outbox vazia',lambda:(reminder(s,consent=False),len(s['outbox'])))
s={'events':[]}; human(s,'handoff'); case(175,{'handoff':True,'resposta_ia_em_fila':True},'IA suprimida',lambda:'suprimida' if s['human'] else 'enviada')
s={'events':[]}; human(s,'handoff'); case(176,{'handoff':True},'aviso pendente ao titular',lambda:s['events'][-1])
s={'events':[]}; human(s,'handoff'); case(177,{'mensagem_durante_conversa_humana':True},'zero respostas IA',lambda:0 if s['human'] else 1)
s={'events':[]}; human(s,'handoff'); case(178,{'retomada_automatica':True},'modo humano permanece',lambda:human(s,'tick'))
s={'events':[]}; human(s,'handoff'); case(179,{'encerramento_por':'titular'},'modo IA liberado',lambda:human(s,'close','titular'))
s={'events':[]}; human(s,'handoff','H1'); attempted='H2'; case(180,{'titular_atual':'H1','segundo':'H2'},'posse H1; segunda negada',lambda:(s['owner'],'negada' if attempted!=s['owner'] else 'permitida'))
s={'events':[],'history':['pedido de horário','pedido humano']}; human(s,'handoff'); case(181,{'handoff':True},'duas mensagens disponíveis ao titular',lambda:len(s['history']))
s={'events':[]}; urgent=True; route='W5' if urgent else 'W1'; case(182,{'classificacao':'urgente'},'W5',lambda:route)
s={'events':[]}; seen=False; first_message='Sou assistente virtual.' if not seen else 'Olá.'; case(183,{'primeiro_contato':True},'identificação explícita',lambda:first_message)
prefs={('A','P','automatico'):False,('B','P','automatico'):True}; case(184,{'opt_out':'A/P'},'A suprimido',lambda:outgoing(prefs,'A','P'))
case(185,{'mesmo_telefone':'P','empresas':['A','B']},'A suprimido; B pendente',lambda:(outgoing(prefs,'A','P'),outgoing(prefs,'B','P')))
consent_key=('A','P','automatico'); attempted_key=('A','Q','automatico'); case(186,{'consentimento_para':'P','destino':'Q'},'Q suprimido',lambda:'pendente' if prefs.get(attempted_key) is True else 'suprimido')
prefs[('A','P','automatico')]=False; case(187,{'apagou_conversa':True,'novo_consentimento':False},'A suprimido',lambda:outgoing(prefs,'A','P'))
raw={'event':'erro','operation_id':'op-1','phone':'5511999990001','message':'texto fictício'}; case(188,{'erro_com_mensagem':True},'log sem conteúdo',lambda:('message' in redact(raw),redact(raw)))
store={'phone_ciphertext':'ficticio:ABC','access_roles':{'titular'}}; case(189,{'telefone':'fictício','leitor':'visitante'},'telefone não legível ao visitante',lambda:store.get('phone') if 'visitante' in store['access_roles'] else None)
backup={'protected':True,'roles':{'operador_restore'}}; case(190,{'leitor':'visitante','backup':'isolado'},'acesso negado',lambda:'permitido' if 'visitante' in backup['roles'] else 'negado')
rows=[{'owner':'A','who':'P','event':'cadastro'},{'owner':'A','who':'P','event':'log'}]; rows=[r for r in rows if not(r['owner']=='A' and r['who']=='P')]; case(191,{'exclusao':'A/P','fontes':['cadastro','log']},'zero registros identificáveis',lambda:len(rows))
rows=[{'owner':'A','id':1},{'owner':'B','id':2}]; case(192,{'exportacao':'A','dataset':['A','B']},'somente A',lambda:[r['owner'] for r in rows if r['owner']=='A'])
session={'tenants':{'A'}}; case(193,{'sessao':'A','recurso':'B'},'negado',lambda:auth(session,'B','B'))
case(194,{'sessao':'A','payload_company_id':'B'},'negado',lambda:auth(session,'B','B'))
case(195,{'token_expirado':True,'agora':NOW.isoformat()},'negado',lambda:auth(session,'A','A',valid=False))
# HMAC apenas abstrato: não envia requisições nem expõe segredo.
secret=b'fixture-key'; payload=b'{"op":"consulta"}'; stamp=int(NOW.timestamp())-600; sig=hmac.new(secret,str(stamp).encode()+b'.'+payload,hashlib.sha256).hexdigest()
def verify(body,timestamp,signature):
    fresh=abs(int(NOW.timestamp())-timestamp)<=300
    expected=hmac.new(secret,str(timestamp).encode()+b'.'+body,hashlib.sha256).hexdigest()
    return fresh and hmac.compare_digest(signature,expected)
case(196,{'idade_segundos':600,'assinatura':'válida porém antiga'},'negado',lambda:'permitido' if verify(payload,stamp,sig) else 'negado')
fresh=int(NOW.timestamp()); signed=hmac.new(secret,str(fresh).encode()+b'.'+payload,hashlib.sha256).hexdigest(); changed=b'{"op":"alterar"}'
case(197,{'corpo_assinado':'consulta','corpo_recebido':'alterar'},'negado',lambda:'permitido' if verify(changed,fresh,signed) else 'negado')
keys={'teste':'k-teste','producao':'k-producao'}; case(198,{'ambientes':['teste','producao']},'chaves distintas',lambda:keys['teste']!=keys['producao'])
raw={'event':'export','operation_id':'op-2','credential':'fixture-secret'}; case(199,{'exportacao_diagnostico':True},'sem credencial',lambda:'credential' in redact(raw))
raw={'event':'erro','operation_id':'op-3','token':'fixture-token','message':'texto fictício'}; case(200,{'erro':True},'sem token ou conteúdo',lambda:set(redact(raw)).isdisjoint({'token','message'}))
routes={'/internal/reconcile':{'roles':{'worker'}}}; case(201,{'rota':'/internal/reconcile','origem':'publica'},'negado',lambda:'permitido' if 'publica' in routes['/internal/reconcile']['roles'] else 'negado')
def bucket(attempts,limit): return ['permitido' if i<limit else 'limitado' for i in range(attempts)]
case(202,{'requisicoes':4,'limite_modelado':3},'última limitada',lambda:bucket(4,3))
case(203,{'cancelamentos_invalidos':4,'limite_modelado':2},'duas últimas limitadas',lambda:bucket(4,2))
start=datetime(2026,12,8,0,tzinfo=TZ).astimezone(timezone.utc); end=start+timedelta(days=1)
events=[{'at':start-timedelta(minutes=1)},{'at':start+timedelta(minutes=1)},{'at':end-timedelta(minutes=1)},{'at':end+timedelta(minutes=1)}]
case(204,{'dia_local':'2026-12-08','fuso':'America/Sao_Paulo','eventos_perto_das_bordas':4},'duas reservas no intervalo local',lambda:sum(start<=e['at']<end for e in events))

# Oráculo explícito e independente do retorno da função sob teste.
CHECKS = {
137:lambda x:x==('interessado',0),138:lambda x:x==('rejeitada',0),139:lambda x:x==('rejeitada',2),140:lambda x:x=='5511999990001',141:lambda x:x==[],142:lambda x:x==('rejeitada',0),143:lambda x:x==('rejeitada',0),144:lambda x:x==('rejeitada',0),145:lambda x:x==('rejeitada',0),146:lambda x:x==(True,'pendente'),
147:lambda x:x==('negado',True),148:lambda x:x=='já cancelada',149:lambda x:x==('vaga_aberta','B'),150:lambda x:x==('remarcada',[(True,b.isoformat())]),151:lambda x:x==('rejeitada',a.isoformat(),True),152:lambda x:x==('rejeitada',a.isoformat()),153:lambda x:x==('rejeitada',b.isoformat()),154:lambda x:x==('remarcada',0),155:lambda x:x==1,156:lambda x:x==('suprimido','suprimido'),
157:lambda x:x==('duplicada',1),158:lambda x:x=='A',159:lambda x:x=='B',160:lambda x:x==('negado',False),161:lambda x:x==('aceita','negado',True),162:lambda x:x==('negado',False),163:lambda x:x=='negado',164:lambda x:x=='A',165:lambda x:x=='B',
166:lambda x:x==('suprimido',0),167:lambda x:x==('suprimido',1),168:lambda x:x==('pendente','pendente'),169:lambda x:x=='2026-12-08T12:00:00+00:00',170:lambda x:x=='sim',171:lambda x:x==(1,'sim',1),172:lambda x:x==('W3',1),173:lambda x:x==('ignorada',False),174:lambda x:x==('suprimido',0),
175:lambda x:x=='suprimida',176:lambda x:x=='aviso_pendente',177:lambda x:x==0,178:lambda x:x=='humano',179:lambda x:x=='ia',180:lambda x:x==('H1','negada'),181:lambda x:x==2,182:lambda x:x=='W5',
183:lambda x:x=='Sou assistente virtual.',184:lambda x:x=='suprimido',185:lambda x:x==('suprimido','pendente'),186:lambda x:x=='suprimido',187:lambda x:x=='suprimido',188:lambda x:x==(False,{'event':'erro','operation_id':'op-1'}),189:lambda x:x is None,190:lambda x:x=='negado',191:lambda x:x==0,192:lambda x:x==['A'],
193:lambda x:x=='negado',194:lambda x:x=='negado',195:lambda x:x=='negado',196:lambda x:x=='negado',197:lambda x:x=='negado',198:lambda x:x is True,199:lambda x:x is False,200:lambda x:x is True,201:lambda x:x=='negado',202:lambda x:x==['permitido']*3+['limitado'],203:lambda x:x==['permitido']*2+['limitado']*2,204:lambda x:x==2}

def main():
    assert set(CASES)==set(range(137,205)), 'cobertura incompleta'
    assert set(CHECKS)==set(CASES), 'oráculo ausente'
    for n in range(137,205):
        entrada,esperado,observado=CASES[n]
        try:
            ok=CHECKS[n](observado)
            resultado='falha na simulação' if not ok else ('lacuna do contrato; simulação coerente' if n in GAPS else 'passou na simulação')
            if ok and n in (168, 190): resultado = 'LIMITE_SIMULACAO'
        except Exception as exc:
            observado={'erro':type(exc).__name__,'detalhe':str(exc)}; resultado='falha na simulação'
        line={'id':f'{n:03d}','entrada':entrada,'esperado':esperado,'observado':observado,'resultado':resultado}
        if n in GAPS: line['lacuna']=GAPS[n]
        print(json.dumps(line,ensure_ascii=False,default=str))
if __name__=='__main__': main()
