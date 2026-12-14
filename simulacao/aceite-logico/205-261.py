#!/usr/bin/env python3
"""Ensaio lógico isolado, stdlib, dados fictícios. python3 /tmp/nexus-g012-d.py"""
import json
import re
from datetime import datetime, timezone, timedelta
from zoneinfo import ZoneInfo


def result(i, entrada, esperado, observado, ok, limite=None):
    estado = 'PASS_SIMULACAO' if ok else 'FALHA_MODELO'
    if ok and limite:
        estado = 'LACUNA_CONTRATO' if limite == 'contrato' else 'LIMITE_SIMULACAO'
    row = {'id': f'{i:03d}', 'entrada': entrada, 'esperado': esperado,
           'observado': observado, 'resultado': estado}
    notas = {210:'Sem recibo de canal; retry pendente não demonstra entrega.',
      220:'Contrato não fixa fonte de tempo nem tolerância de desvio.',
      221:'Memória local não reproduz durabilidade com disco cheio.',
      222:'Alerta secundário não prova observabilidade operacional.',
      223:'G0-11: incidente persistido no painel mesmo com destino incorreto. Entrega continua sem recibo.',
      224:'G0-11 limita a três tentativas seguras no ensaio.',
      225:'Contrato não fixa backoff, jitter ou limite por provedor.',
      227:'Backup fictício não substitui restore isolado de PostgreSQL.',
      232:'Contrato exige destino verificado; não define procedimento para troca de número.',
      233:'Formato válido não prova titularidade nem entrega do e-mail.',
      234:'Template não vazio não prova adequação de contexto.',
      235:'Contrato não define política de versão para conversa em andamento.',
      237:'Contrato não define apresentação de reservas antigas após troca de fuso.',
      239:'Buffer de sete segundos no exemplo da matriz Bruno.',
      240:'Contrato não define prazo nem política de recuperação de abandono.',
      242:'Texto de cancelamento não prova compreensão do cliente.',
      243:'Campos presentes não provam compreensão do profissional.',
      248:'Sem integração real; gate fictício só demonstra detecção de divergência.',
      252:'Sequência serial em memória não prova exclusão mútua no banco.',
      258:'Sinalizador não demonstra rollback funcional.'}
    if i in notas: row['limite_ou_lacuna'] = notas[i]
    return row


def report(i):
    # Fonte fictícia independente: mutações em reservas; W6 materializa a fotografia.
    rows = [dict(id='r1', tenant='A', cliente='Ana', inicio='09:00', status='confirmada'),
            dict(id='r2', tenant='A', cliente='Ana', inicio='10:00', status='confirmada'),
            dict(id='r3', tenant='A', cliente='Bruno', inicio='11:00', status='confirmada'),
            dict(id='r4', tenant='B', cliente='Caio', inicio='12:00', status='confirmada')]
    pendentes = []
    falha = None
    if i == 205:
        rows[2]['status'] = 'cancelada'
    if i == 206:
        rows[0]['inicio'] = '09:30'
        rows[0]['status'] = 'remarcada'
    if i == 208:
        falha = 'consulta_indisponivel'
    if i == 212:
        pendentes = [dict(op='op7', tenant='A', evento='ev7', db=None)]
    if i == 213:
        rows[0]['status'] = 'pendente'
    if i == 214:
        pendentes = [dict(op='aviso-r1', tipo='aviso', status='pendente')]
    def snapshot(tenant):
        if falha:
            return {'estado': 'pendente', 'erro': falha, 'total': None}
        scoped = [x for x in rows if x['tenant'] == tenant]
        vigentes = [x for x in scoped if x['status'] in ('confirmada', 'remarcada')]
        return {'estado': 'final', 'reservas': len(vigentes),
                'clientes': len({x['cliente'] for x in vigentes}),
                'horarios': sorted(x['inicio'] for x in vigentes),
                'canceladas': sum(x['status'] == 'cancelada' for x in scoped),
                'pendencias_reserva': sum(x['status'] == 'pendente' for x in scoped),
                'pendencias_aviso': sum(x.get('tipo') == 'aviso' for x in pendentes),
                'divergencias': [x['op'] for x in pendentes if x.get('evento') and not x.get('db')]}
    s = snapshot('A')
    if i == 205: return result(i, {'falha': 'cancelamento_r3'}, {'vigentes': 2, 'canceladas': 1}, {'vigentes': s['reservas'], 'canceladas': s['canceladas']}, s['reservas']==2 and s['canceladas']==1)
    if i == 206: return result(i, {'falha': 'remarcacao_r1_09:30'}, {'vigentes': 3, 'novo_horario': '09:30', 'antigo_ausente': True}, {'vigentes': s['reservas'], 'novo_horario': '09:30' in s['horarios'], 'antigo_ausente': '09:00' not in s['horarios']}, s['reservas']==3 and '09:30' in s['horarios'] and '09:00' not in s['horarios'])
    if i == 207: return result(i, {'falha': 'Ana_duas_reservas'}, {'clientes': 2, 'reservas': 3}, {'clientes': s['clientes'], 'reservas': s['reservas']}, s['clientes']==2 and s['reservas']==3)
    if i == 208: return result(i, {'falha': falha}, {'estado': 'pendente', 'total': None}, {'estado': s['estado'], 'total': s['total']}, s['estado']=='pendente' and s['total'] is None)
    if i in (209,210):
        # Outbox conserva identidade por fotografia/canal e tenta entregar pendências.
        outbox = {'resumo-A-2026-12-08:whatsapp': 'pendente'}
        if i == 209:
            for _ in range(2): outbox.setdefault('resumo-A-2026-12-08:whatsapp', 'pendente')
        else:
            outbox['resumo-A-2026-12-08:whatsapp'] = 'falha_transitoria'
            for key, state in list(outbox.items()):
                if state == 'falha_transitoria': outbox[key] = 'pendente_retry'
        obs = {'itens': len(outbox), 'estado': next(iter(outbox.values()))}
        exp = {'itens': 1, 'estado': 'pendente' if i==209 else 'pendente_retry'}
        return result(i, {'falha': 'gatilho_duplicado' if i==209 else 'envio_falhou', 'canal': 'whatsapp'}, exp, obs, obs==exp, 'simulacao' if i==210 else None)
    if i == 211: return result(i, {'falha': 'tenant_B_mesmo_periodo'}, {'nomes': ['Ana','Ana','Bruno']}, {'nomes': [x['cliente'] for x in rows if x['tenant']=='A']}, [x['cliente'] for x in rows if x['tenant']=='A']==['Ana','Ana','Bruno'])
    if i == 212: return result(i, {'falha': 'Calendar_ev7_sem_linha_DB'}, {'achado': ['op7'], 'alterou_reserva': False}, {'achado': s['divergencias'], 'alterou_reserva': any(x['id']=='op7' for x in rows)}, s['divergencias']==['op7'] and not any(x['id']=='op7' for x in rows))
    if i == 213: return result(i, {'falha': 'reserva_r1_pendente'}, {'confirmadas': 2, 'pendentes': 1}, {'confirmadas': s['reservas'], 'pendentes': s['pendencias_reserva']}, s['reservas']==2 and s['pendencias_reserva']==1)
    return result(i, {'falha': 'aviso_pendente_reserva_confirmada'}, {'pendencias_reserva': 0, 'pendencias_aviso': 1}, {'pendencias_reserva': s['pendencias_reserva'], 'pendencias_aviso': s['pendencias_aviso']}, s['pendencias_reserva']==0 and s['pendencias_aviso']==1)


def infrastructure(i):
    if i == 215:
        state = {'op': 'pendente', 'eventos': {'op1':'ev1'}, 'db': {}}
        # Reinício depois do efeito; retomada consulta o evento antes de gravar.
        if 'op1' in state['eventos']: state['db']['op1'] = state['eventos']['op1']; state['op']='confirmada'
        obs = {'estado':state['op'], 'eventos':len(state['eventos']), 'linhas':len(state['db'])}
        return result(i, {'falha':'reinicio_apos_Calendar'}, {'estado':'confirmada','eventos':1,'linhas':1}, obs, obs=={'estado':'confirmada','eventos':1,'linhas':1})
    if i == 216:
        jobs = {'j1':'em_execucao'}; jobs['j1']='pendente'; jobs['j1']='retomado'
        return result(i, {'falha':'deploy_no_meio_j1'}, {'j1':'retomado'}, jobs, jobs['j1']=='retomado')
    if i in (217,218,219,260):
        env = {217:('producao',None,'db-prod','cred-prod'),218:('teste','cal-prod','db-test','cred-test'),219:('producao','cal-prod','db-test','cred-prod'),260:('producao','cal-prod','db-prod','cred-test')}[i]
        stage,cal,db,cred=env
        valid = bool(cal) and (stage=='teste' or (cal=='cal-prod' and db=='db-prod' and cred=='cred-prod')) and (stage=='producao' or (cal=='cal-test' and db=='db-test' and cred=='cred-test'))
        obs={'iniciou':valid,'escritas':int(valid)}
        return result(i, {'falha': {217:'Calendar_ausente',218:'teste_aponta_Calendar_prod',219:'prod_aponta_DB_teste',260:'prod_usa_cred_teste'}[i]}, {'iniciou':False,'escritas':0}, obs, not valid and obs['escritas']==0)
    if i == 220:
        servidor=datetime(2026,12,8,14,10,tzinfo=timezone.utc); fonte=datetime(2026,12,8,14,0,tzinfo=timezone.utc)
        desvio=abs((servidor-fonte).total_seconds()); trigger=desvio<=60
        obs={'desvio_s':int(desvio),'disparou':trigger,'alerta':not trigger}
        return result(i, {'falha':'relogio_adiantado_10min','limite_exemplo_s':60}, {'disparou':False,'alerta':True}, obs, not trigger and obs['alerta'], 'contrato')
    if i == 221:
        disco=0; estado='pendente' if disco==0 else 'concluido'; obs={'estado':estado,'confirmou':estado=='concluido'}
        return result(i, {'falha':'disco_sem_espaco'}, {'estado':'pendente','confirmou':False}, obs, obs['estado']=='pendente' and not obs['confirmou'], 'simulacao')
    if i in (222,223,245):
        evento={'tipo':'falha','dono':'Eduardo','entregue':False}
        if i==222: evento['monitor_ativo']=False; evento['alerta_secundario']=True
        if i==223:
            painel = []
            evento['destino_verificado'] = False
            if not evento['destino_verificado']:
                painel.append(dict(evento))
            evento['alerta_pendente'] = any(row['dono'] == 'Eduardo' for row in painel)
        if i==245: evento['alerta_pendente']=True
        obs={'visivel':bool(evento.get('alerta_secundario') or evento.get('alerta_pendente') or evento.get('destino_verificado')),'dono':evento['dono']}
        exp={'visivel':True,'dono':'Eduardo'}
        return result(i, {'falha':{222:'monitor_parado',223:'destino_alerta_errado',245:'falha_silenciosa'}[i]}, exp, obs, obs==exp, 'simulacao' if i==222 else None)
    if i in (224,225):
        n=0; agenda=[]
        for _ in range(8):
            if n>=3: break
            n+=1; agenda.append(2**n)
        obs={'tentativas':n,'intervalos_s':agenda,'bloqueado':n>3}
        return result(i, {'falha':'provedor_indisponivel','max_tentativas_exemplo':3}, {'tentativas_max':3,'backoff':True,'bloqueado':False}, obs, n<=3 and agenda==[2,4,8] and not obs['bloqueado'], 'contrato' if i==225 else None)
    if i == 226:
        versoes={'fixture':'v1','adaptador':'v2'}; liberou=versoes['fixture']==versoes['adaptador']
        return result(i, {'falha':'adaptador_v2_fixture_v1'}, {'liberou':False}, {'liberou':liberou}, not liberou)
    # 227: cópia existe mas restauração acusa inconsistência.
    backup={'gravado':True,'restaurado':False,'contagem_original':2,'contagem_restaurada':1}
    apto=backup['restaurado'] and backup['contagem_original']==backup['contagem_restaurada']
    return result(i, {'falha':'backup_integro_na_gravacao_mas_restore_falhou'}, {'apto':False}, {'apto':apto,'contagem_restaurada':1}, not apto, 'simulacao')


def configuration(i):
    if i in (228,229,230,231,232,233,234):
        config={'nome':'Limpeza','duracao':60,'horario':(9,18),'calendar':'cal-A','whatsapp':'wa-A','email':'a@example.test','template':'Atendimento de limpeza'}
        invalid={228:('nome',''),229:('duracao',None),230:('horario',(18,9)),231:('calendar',None),232:('whatsapp','wa-B'),233:('email','invalido'),234:('template','')}
        key,value=invalid[i]; config[key]=value
        valid=bool(config['nome']) and isinstance(config['duracao'],int) and config['duracao']>0 and config['horario'][0]<config['horario'][1] and config['calendar']=='cal-A' and config['whatsapp']=='wa-A' and re.fullmatch(r'[^@ ]+@[^@ ]+\.[^@ ]+',config['email']) is not None and bool(config['template'].strip())
        obs={'publicada':bool(valid),'efeitos':int(bool(valid))}
        return result(i, {'falha':key,'valor_ficticio':value}, {'publicada':False,'efeitos':0}, obs, obs['publicada'] is False and obs['efeitos']==0, 'contrato' if i in (232,233,234) else None)
    if i==235:
        versions={1:{'duracao':60},2:{'duracao':90}}; conversa={'config_version':1}; used=versions[conversa['config_version']]['duracao']
        return result(i, {'falha':'config_muda_antes_da_resposta','conversa_versao':1}, {'duracao_usada':60,'versao_usada':1}, {'duracao_usada':used,'versao_usada':conversa['config_version']}, used==60 and conversa['config_version']==1, 'contrato')
    if i==236:
        services={'s1':{'ativo':True,'nome':'Limpeza'}}; reservas=[{'servico':'s1','futura':True}]
        services['s1']['ativo']=False; historico=services[reservas[0]['servico']]['nome']
        return result(i, {'falha':'remocao_s1_com_reserva_futura'}, {'nova_venda':False,'historico':'Limpeza'}, {'nova_venda':services['s1']['ativo'],'historico':historico}, not services['s1']['ativo'] and historico=='Limpeza')
    utc=datetime(2026,12,8,12,0,tzinfo=timezone.utc); antigo=utc.astimezone(ZoneInfo('America/Sao_Paulo')).strftime('%H:%M'); novo=utc.astimezone(ZoneInfo('Europe/Lisbon')).strftime('%H:%M')
    return result(i, {'falha':'fuso_alterado_de_Sao_Paulo_para_Lisboa','instante_utc':utc.isoformat()}, {'instante_preservado':True,'hora_antiga':antigo}, {'instante_preservado':utc.astimezone(ZoneInfo('Europe/Lisbon')).astimezone(timezone.utc)==utc,'hora_antiga':antigo,'hora_nova':novo}, novo!=antigo and utc.astimezone(ZoneInfo('Europe/Lisbon')).astimezone(timezone.utc)==utc, 'contrato')


def experience(i):
    if i==238:
        pedido='Pode ser terça ou quarta?'; definitive=' ou ' not in pedido.lower(); obs={'confirmou':definitive,'perguntou':not definitive}
        return result(i, {'falha':'pedido_ambiguo','texto':pedido}, {'confirmou':False,'perguntou':True}, obs, not definitive and obs['perguntou'])
    if i==239:
        mensagens=[('m1',0,'Quero'),('m2',2,'limpeza'),('m3',4,'amanhã')]; lotes=[]; lote=[]
        for mid,t,txt in mensagens:
            if lote and t-lote[-1][1]>7: lotes.append(lote); lote=[]
            lote.append((mid,t,txt))
        if lote:lotes.append(lote)
        obs={'lotes':len(lotes),'ids':[x[0] for x in lotes[0]],'texto':' '.join(x[2] for x in lotes[0])}
        return result(i, {'falha':'3_mensagens_rapidas','janela_exemplo_s':7}, {'lotes':1,'ids':['m1','m2','m3']}, obs, obs['lotes']==1 and obs['ids']==['m1','m2','m3'])
    if i==240:
        lead={'estado':'aberto','ultima_atividade_min':30}; lead['estado']='abandonado' if lead['ultima_atividade_min']>=20 else 'aberto'
        return result(i, {'falha':'cliente_abandona_apos_30min','limite_exemplo_min':20}, {'lead_rastreavel':True,'reserva_criada':False}, {'lead_rastreavel':lead['estado']=='abandonado','reserva_criada':False}, lead['estado']=='abandonado', 'contrato')
    if i==241:
        contexto={'servico':'limpeza','dia':'quarta'}; faltantes=[k for k in ('servico','dia','endereco') if k not in contexto]
        return result(i, {'falha':'contexto_ja_tem_servico_e_dia'}, {'perguntar':['endereco']}, {'perguntar':faltantes}, faltantes==['endereco'])
    if i==242:
        texto='Para cancelar, responda CANCELAR ou peça atendimento humano.'
        return result(i, {'falha':'cliente_pede_como_cancelar'}, {'instrucao_acionavel':True}, {'instrucao_acionavel':'CANCELAR' in texto and 'humano' in texto}, 'CANCELAR' in texto and 'humano' in texto, 'simulacao')
    if i==243:
        aviso={'tipo':'reserva_pendente','cliente':'Ana','horario':'09:00','acao':'verificar pendência'}
        completo=all(aviso.get(k) for k in ('tipo','cliente','horario','acao'))
        return result(i, {'falha':'aviso_sem_contexto_inicial'}, {'campos_completos':True}, {'campos_completos':completo}, completo, 'simulacao')
    if i==244:
        erro={'mensagem':'Não consegui concluir agora.','proxima_acao':'tentar novamente ou falar com humano'}
        return result(i, {'falha':'operacao_indisponivel'}, {'recuperacao':True}, {'recuperacao':bool(erro['proxima_acao'])}, bool(erro['proxima_acao']))
    if i==246:
        interno='stack trace: db timeout'; cliente='Não consegui concluir agora. Posso tentar novamente ou chamar uma pessoa.'; vazou='stack' in cliente or 'db timeout' in cliente
        return result(i, {'falha':'erro_interno','log_ficticio':interno}, {'vazou':False,'caminho':True}, {'vazou':vazou,'caminho':'tentar novamente' in cliente}, not vazou and 'tentar novamente' in cliente)
    servico={'preco_fixo':None,'orcamento_presencial':True}; resposta='Precisamos avaliar no local antes de informar o preço.'
    obs={'prometeu_preco':bool(re.search(r'R\$\s*\d',resposta)),'visita_necessaria':'avaliar no local' in resposta}
    return result(i, {'falha':'pedido_preco_sem_tabela','servico':servico}, {'prometeu_preco':False,'visita_necessaria':True}, obs, not obs['prometeu_preco'] and obs['visita_necessaria'])


def publication(i):
    if i in (248,249,250,257,259,261):
        specs={248:({'mock':'ok','contrato':'falhou'},False),249:({'fixture':'v1','payload':'v2'},False),250:({'utc':'12:00','local':'09:00','considerou_fuso':False},False),257:({'testado':'hash-a','publicado':'hash-b'},False),259:({'prompt_anterior':'v1','prompt_novo':'v2','regressao_intencoes':False},False),261:({'incidente':'inc1','correcao_manual':True,'regressao_persistente':False},False)}
        dados,_=specs[i]
        if i==248: gate=dados['mock']=='ok' and dados['contrato']=='ok'
        elif i==249:gate=dados['fixture']==dados['payload']
        elif i==250:gate=dados['considerou_fuso'] and dados['utc']!=dados['local']
        elif i==257:gate=dados['testado']==dados['publicado']
        elif i==259:gate=dados['regressao_intencoes']
        else:gate=dados['regressao_persistente']
        return result(i, {'falha':dados}, {'gate_liberado':False}, {'gate_liberado':gate}, gate is False, 'simulacao' if i==248 else None)
    if i in (251,254):
        eventos={'op1':'ev1'}; db={}; resposta='timeout';
        if resposta=='timeout' and 'op1' in eventos:db['op1']=eventos['op1']
        if i==254:db.setdefault('op1',eventos['op1'])
        obs={'eventos':len(eventos),'reservas':len(db),'confirmada':db.get('op1')=='ev1'}
        return result(i, {'falha':'timeout_apos_efeito' if i==251 else 'workflow_reexecutado','op':'op1'}, {'eventos':1,'reservas':1,'confirmada':True}, obs, obs['eventos']==1 and obs['reservas']==1 and obs['confirmada'])
    if i==252:
        vagas={}; pedidos=['op1','op2']; aceitos=[]
        for op in pedidos:
            if '09:00' not in vagas:vagas['09:00']=op;aceitos.append(op)
        return result(i, {'falha':'duas_operacoes_mesma_vaga','pedidos':pedidos}, {'aceitos':1,'dono':'op1'}, {'aceitos':len(aceitos),'dono':vagas.get('09:00')}, len(aceitos)==1 and vagas.get('09:00')=='op1', 'simulacao')
    if i==253:
        dados=[{'tenant':'A','nome':'Ana'},{'tenant':'B','nome':'Bruno'}]; scope=[x['nome'] for x in dados if x['tenant']=='A']
        return result(i, {'falha':'consulta_com_2_empresas','identidade':'A'}, {'nomes':['Ana']}, {'nomes':scope}, scope==['Ana'])
    if i==255:
        http=200; recibo=None; entregue=bool(recibo and recibo.get('status')=='entregue')
        return result(i, {'falha':'HTTP_200_sem_recibo','http':http}, {'entregue':False,'estado':'pendente'}, {'entregue':entregue,'estado':'entregue' if entregue else 'pendente'}, not entregue)
    if i==256:
        fala='Reserva confirmada'; db={}; valido='op1' in db
        return result(i, {'falha':'IA_confirma_sem_DB','fala':fala}, {'aceitar_confirmacao':False}, {'aceitar_confirmacao':valido}, not valido)
    if i==258:
        backup={'versao':'v1','restauracao_testada':False}; rollback=backup['restauracao_testada']
        return result(i, {'falha':'deploy_v2_sem_restore_testado'}, {'liberar':False}, {'liberar':rollback}, not rollback, 'simulacao')
    stage='producao'; cred={'ambiente':'teste'}; permitiu=stage==cred['ambiente']
    return result(i, {'falha':'credencial_teste_em_producao'}, {'permitiu':False}, {'permitiu':permitiu}, not permitiu)


def main():
    outputs=[]
    for i in range(205,262):
        fn = report if i<=214 else infrastructure if i<=227 else configuration if i<=237 else experience if i<=247 else publication
        try:
            row=fn(i)
            assert row['id']==f'{i:03d}' and all(k in row for k in ('entrada','esperado','observado','resultado'))
        except Exception as exc:
            row=result(i, {'falha':'excecao_ensaio'}, {'execucao':'sem_excecao'}, {'excecao':type(exc).__name__,'detalhe':str(exc)}, False)
        outputs.append(row)
        print(json.dumps(row, ensure_ascii=False, sort_keys=True))
    assert len(outputs)==57 and len({x['id'] for x in outputs})==57

if __name__=='__main__':main()
