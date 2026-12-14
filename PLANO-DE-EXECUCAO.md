# Plano de execução da Matriz Universal da NEXUS IA

**Base de partida em 12/12/2026 · revisão do repositório `ed2d0ce` · próximo gate G2.**

Eduardo precisa atender um cliente enquanto está trabalhando, transformar uma escolha explícita em uma reserva no Google Calendar e terminar o dia sabendo quem agendou. O plano começa pela integridade desse compromisso no banco. O piloto só chega ao WhatsApp real quando for possível seguir a mesma reserva da mensagem original ao evento, ao aviso e ao fechamento diário.

## Como usar este plano

1. Localize o primeiro gate aberto na sequência G0–G22. Hoje é G2 entre as fases de construção. G0 conserva provas externas adiadas.
2. Execute as tarefas numeradas da fase em ordem. O gate identifica **quando** construir. O contrato identifica **qual comportamento** demonstrar. O workflow identifica **onde** o n8n participa.
3. Registre a revisão testada, ambiente, entrada fictícia, esperado, observado, recibo e condição de recuperação. Libere o gate com a evidência da camada que determina o resultado.
4. Se uma prova externa estiver adiada, pode-se preparar e exercitar localmente a parte independente. Registre o aceite local e mantenha aberta a capacidade dependente. A autorização de Eduardo para G1 cobriu a fundação local. Ativação de caminho real exige seu aceite integrado e a decisão do piloto.
5. Use o índice para passar da promessa à implementação: [premissas](#premissas), [responsabilidades](#responsabilidades), [cobertura comercial](#cobertura), [pendências externas](#externos), [cronograma](#cronograma), [decisões e publicação](#publicacao).

<a id="premissas"></a>

## Premissas do produto

| Tema | Decisão que orienta a construção | Consequência verificável |
|---|---|---|
| Marca e universalidade | NEXUS IA é a empresa. Matriz Universal é o núcleo. Agente Saúde BR é uma aplicação vertical. Especialidades da mesma família usam o mesmo template. | Alterar serviços, linguagem e políticas pelo cadastro mantém os contratos e workflows comuns. |
| Primeiro operador | Eduardo, autônomo de limpeza e jardinagem, um negócio, um número de atendimento e uma agenda. | O titular configura, recebe avisos e assume exceções sozinho. O piloto mede o esforço manual real. |
| Informação comercial | Usar somente dados autorizados do negócio. Na jardinagem, fotos podem ajudar, mas o preço final pode exigir visita. O relato de saída mínima de R$ 250 é específico de Eduardo. | Oferecer avaliação presencial quando necessário. Nenhuma tabela universal de preço, diagnóstico ou prescrição. |
| Limites da oferta | WhatsApp em texto e Google Calendar. E-mail opcional para entrega operacional ao profissional. ERP, pagamentos, prontuário, campanhas e controle de presença ficam fora do piloto. | O cliente adota a agenda da solução. O profissional recebe o resumo sem preencher baixas de atendimento. |
| Equipes | Prever vários profissionais, serviços e calendários dentro do mesmo negócio, inclusive calendários secundários em uma conta Google. | Testar vínculos e isolamento com fixtures. Liberar modo equipe e novos templates em R3, após validar o autônomo. |
| Conhecimento e mídia | Catálogo, orientações, FAQ, horário e políticas versionados por negócio. RAG vetorial, processamento completo de fotos e transcrição não são pré-requisitos da primeira entrega. | Informação ausente gera esclarecimento ou humano. Tipo não suportado tem tratamento definido; envio de foto não produz orçamento automaticamente. |
| Titular e identidade | A sessão do servidor define negócio, papel e recurso. Na conversa, a conta autenticada do canal define a empresa; número de origem normalizado identifica quem pode alterar a reserva. | Mesmo telefone em empresas distintas continua isolado. Troca de número exige tratamento humano; terceiros não recebem dados da reserva. |
| Limite contra abuso | Até duas reservas futuras por telefone e negócio. Consulta é livre. A remarcação conserva uma identidade lógica. | A terceira criação simultânea é recusada antes do Calendar. O teto de reservas não cria um teto de consultas ou remarcações. |
| Agenda e bloqueios | O profissional configura duração, intervalo, fuso IANA, faixas e exceções. O cliente informa preferências. A API consulta disponibilidade antes de oferecer e imediatamente antes de criar ou remarcar. | Sugerir horários redondos quando cabem. Leitura incompleta impede escrita; nova leitura ou humano. Edição manual posterior ao último check é limite do provedor; concorrência da NEXUS é responsabilidade da API. |
| Intenção e recuperação | Escolha explícita da oferta, vinculada à conversa, horário e revisão. Persistir operação e ID externo determinístico antes da escrita. | Dois “sim” para a mesma escolha convergem. “Sim” diante de duas opções exige esclarecimento. Timeout depois da criação dispara busca pelo mesmo ID. |
| Reserva e aviso | A reserva depende do efeito confirmado no Calendar e do registro persistido. Cada entrega tem identidade, canal, destinatário verificado e estado próprios. | Falha ao avisar o profissional deixa a reserva confirmada. Reconciliar ou repetir somente a entrega afetada. |
| Espera e lembrete | Oferta uma vaga ao primeiro elegível, com validade. Lembrete verifica revisão, titularidade, vigência e preferência. | Apenas um aceite ocupa a vaga. “SIM” no lembrete confirma a reserva existente. Resposta atrasada não reativa cancelamento. |
| Handoff | O profissional pode assumir pelo painel, receber contexto, responder, encerrar e devolver à IA por comando explícito. | Mesmo uma resposta já preparada deve respeitar a posse humana. Falha de notificação mantém pendência visível. |
| Resumo e indicadores | O resumo diário é obrigatório. Considera quem agendou no período e a situação das reservas no corte local. Cliente distinto, reservas mantidas e situação do aviso são medidas separadas. | Duas reservas de Ana contam uma cliente e duas reservas; remarcação conta uma vez. Falha de leitura mantém o resumo pendente. |
| Leads e cópia central | Registrar lead por conta e contato, com UUID próprio. A tabela de segurança da NEXUS espelha os dados coletados e acrescenta a origem imutável do agente. | Transação única no banco de negócio. O próprio cliente não lê o espelho central. Correção, exclusão cabível e restauração abrangem as duas representações. Uso comercial secundário exige decisão e fundamento próprios. |
| Privacidade e retenção | Histórico disponível para a finalidade documentada. Logs técnicos sanitizados por no mínimo seis meses de calendário; backups padrão de 30 dias. Consentimento por negócio e finalidade. | SAIR suspende a comunicação aplicável inclusive se enfileirada. Restore reaplica preferências e restrições antes da reabertura. A rotação do backup não encurta o histórico consultável. |
| Simplicidade | Projeto novo no WSL. A matriz Bruno sanitizada permanece referência de topologia. Banco, API e recursos nativos concentram a complexidade que protege o dado. | Um novo nó exige risco concreto, dono e contraprova. As dez disciplinas de engenharia orientam revisão; não multiplicam agentes ou workflows. |

<a id="responsabilidades"></a>

## Arquitetura e responsabilidade pela decisão

| Componente | Responsabilidade e fronteira |
|---|---|
| Painel React/Vite e API Fastify/TypeScript | Mesmo endereço local. O painel mostra a operação. A API autentica, autoriza, valida, transaciona e reconcilia. Só o titular vê as conexões e dados do próprio negócio. |
| PostgreSQL | Na fundação, um serviço com dois bancos e usuários separados: `nexus` para o domínio e a tabela de segurança; `n8n` para o orquestrador. A API é a única dona da escrita do domínio. |
| n8n | Coordena entradas, timers, agrupamento e tentativas. Contrato autenticado com a API distingue a tentativa (`request_id`) da intenção estável (`operation_id`). Mesma chave com outros argumentos é conflito. Revalidar autorização em reexecução. |
| IA | Gemini é a referência da matriz. Fixar e avaliar a versão candidata em G9. A IA recebe contexto isolado e propõe intenção e argumentos. Regras de autorização, limite e confirmação pertencem à API. |
| Provedores | Google comprova ocupação e efeitos da agenda. Evolution e e-mail comprovam apenas o que seus recibos permitem. Uma entrega aceita pode continuar sem confirmação de entrega final. |
| Recuperação | Uma fila de saída persistente (outbox) associa cada aviso à mudança confirmada. Retentativas limitadas, estado incerto e reconciliação por ID evitam repetir a jornada inteira. Erro recorrente vira pendência com responsável. |
| Operação | Engenharia decide rotina, versões e testes. Eduardo é o responsável humano pelo piloto, autoriza contas externas e decide custo, dados, canal, ativação e pausa. A revisão crítica registrada em G0-14 mede independência da evidência; nenhuma revisão externa deve ser presumida. |

**Montagem do n8n.** W1 Atendimento reúne C01 entrada, C02 agrupamento, C03 decisão e C12 consentimento. W2 Saída executa C04. W3 Agenda e espera reúne C05 disponibilidade, C06 criação, C07 cancelamento, C08 remarcação e C09 espera. W4 Lembretes executa C10. W5 Atendimento humano executa C11. W6 Resumo e indicadores reúne C13 e C14. W-ERR recebe falhas técnicas inesperadas, identifica a execução e registra a pendência na API. Na matriz de testes, IDs como C01 e C40 são casos de composição, numerados separadamente dos contratos.

Evoluir cada unidade à medida que seu contrato chega: G7–G9 formam W1, G10 introduz W2, G11–G15 constroem W3, G16 introduz W4, G17 introduz W5, G18 completa W1 e G19–G20 formam W6. Ligar W-ERR ao primeiro workflow que passar a executar em ensaio e exercitá-lo novamente em G21. A cópia de Bruno e o receptor mínimo já existentes não representam esses workflows completos.

<a id="cobertura"></a>

## Das 12 funcionalidades à prova de aceite

Os números de três dígitos identificam riscos na matriz serial. A coluna de gates aponta onde integrar ou verificar cada entrega.
| Função comercial | Contratos | Workflows | Gates principais | Casos vinculados | Evidência exigida e condição de reprovação |
|---|---|---|---|---|---|
| 1. Catálogo e informações comerciais | 01, 02, 03 | W1 | G6–G9 | 003, 047, 115, 247, C01 | Comparar a resposta com catálogo vigente e lote de mensagens. Preço inventado ou serviço de outro negócio reprova. |
| 2. Orientações por serviço | 03, 04 | W1, W2 | G6, G9, G10 | 119, 124, C01; caso próprio G21 | Enviar dois serviços com instruções distintas. Conferir texto, serviço e destino na saída. Orientação trocada reprova. |
| 3. Confirmação e aviso ao profissional | 04, 05, 06 | W2, W3 | G10–G12 | 044, 090, 091, 146, C21, C24 | Uma reserva e dois avisos com estados independentes. Confirmação antes do evento ou nova reserva ao repetir aviso reprova. |
| 4. Leads e cópia de segurança da NEXUS | 01, 02, 06 | W1, W3 | G2, G4, G5, G7, G8, G12 | 002, 056, 137, C30, G7-L01 a G7-L07 | Conferir o cadastro, a cópia com origem e o filtro de interessados do painel. Reserva confirmada sai do filtro. Duplicidade, captura de eco, acesso cruzado ou cópia órfã reprovam. |
| 5. Estado da reserva e confirmação do cliente | 06, 07, 08, 10 | W3, W4 | G12–G14, G16 | 150, 170, 171, 173, C15 | Conferir reserva, revisão e resposta ao lembrete. SIM que cria compromisso ou reativa cancelamento reprova. |
| 6. Resumo diário e indicadores básicos | 04, 13, 14 | W2, W6 | G10, G19, G20 | 204, 205, 206, 207, 208, C23, C39, C40 | Recontar clientes e reservas no fuso do negócio. Contar aviso, duplicar remarcação ou publicar zero após erro de consulta reprova. |
| 7. Autônomo com uma agenda | 03, 04, 05, 06, 11 | W1, W2, W3, W5 | G5, G6, G9–G12, G17, G22 | 073, 090, 098, 175, C17, C18 | No piloto, verificar horário na agenda certa e posse humana após transferência. Gravar sem leitura válida ou IA responder após o titular assumir reprova. |
| 8. Equipe com múltiplas agendas | 05, 06 | W3 | G6, G11, G12; expansão R3 | 087, 124, 135; caso próprio R3 | Usar dois profissionais da mesma empresa; ocupar um horário em apenas uma agenda e conferir oferta e criação na outra. Evento no calendário errado reprova. Piloto autônomo não libera equipe. |
| 9. Lista de espera | 04, 07, 09 | W2, W3 | G10, G13, G15 | 158, 159, 160, 161, C11, C12 | Vaga liberada gera oferta ao primeiro elegível. Aceite vencido ou duas reservas da mesma vaga reprovam. |
| 10. Lembrete com confirmação, cancelamento e remarcação | 04, 07, 08, 10 | W2, W3, W4 | G10, G13, G14, G16 | 147, 151, 156, 166, 171, C13, C16 | Conferir número, revisão e situação imediatamente antes do envio. Resposta de terceiro ou lembrete da reserva antiga reprova. |
| 11. Identificação da IA e saída da automação | 01, 03, 04, 12 | W1, W2 | G7, G9, G10, G18 | 174, 183, 184, 185, C20, R07 | Conferir identificação no primeiro contato e suprimir item já enfileirado após SAIR. Afetar a preferência de outra empresa reprova. |
| 12. Templates por família profissional | 03 | W1 | G6, G9; expansão R3 | 115, 234, 235, 247; caso próprio G21 | No piloto, usar a configuração de jardinagem e um orçamento que exige visita. Responder com instrução de outro template ou preço sem autorização reprova. |

**Releases.** R0 agrupa conversa e saída até G10. R1 agrega agenda, cancelamento, remarcação e painel até G14. R2 fecha o acompanhamento com espera, lembretes, humano, consentimento, resumo e indicadores básicos conferidos até G20. G21 valida a candidata completa e G22 decide o piloto. R3 concentra expansão multiprofissional, novos templates e indicadores avançados. Uma release parcial permite ensaio da capacidade construída.

<a id="externos"></a>

## Dívidas de prova e momento de retomada

| Frente | Prova existente | Próxima ação e responsável | Capacidade que depende da prova |
|---|---|---|---|
| WhatsApp · itens 5–6 | Receptor interno autenticado passou em 403/403/200 com ID fictício; QR emitido no ensaio. | Eduardo vincula o aparelho de teste. Engenharia observa estado aberto, mesmo ID da mensagem na Evolution e no n8n, reentrega, eco e recibo de saída. | Contratos de entrada e envio reais em G7/G10 e jornada G21. O pareamento está adiado a pedido de Eduardo. |
| Google Calendar · item 7 | Contrato e simulações, sem aceite real do OAuth. | Eduardo indica conta e agenda exclusiva e concede acesso. Engenharia verifica escopo, free/busy, cria um evento, descarta o retorno, encontra pelo ID, remarca, cancela e confere a vaga. | Vínculo na tela G5 e aceites reais de agenda em G11–G14/G21. Construção e testes locais podem preparar a integração. |
| E-mail · item 8 | Contrato lógico. Provedor, remetente e destinatário de ensaio pendentes. | Retomar com Eduardo quando o canal for habilitado; engenharia prova aceite, rejeição e timeout, com reconciliação. O adiamento do teste conserva a obrigação de entregar o resumo por um destino verificado. | W2 e resumo G19–G21. Uma mudança de canal para o piloto depende de decisão explícita que cubra o autônomo sem segundo WhatsApp. |
| Evidências e liberação · itens 9–10 | Item 9 parcial. Eduardo autorizou a fundação local no item 10. | Acrescentar recibos sanitizados quando cada ensaio voltar. Registrar ambiente, revisão, limitações e dono. | G21 e G22 exigem evidência dos canais habilitados. A aprovação de G1 não equivale a autorização de produção. |
| Segredos expostos e CI remota | Cópia de Bruno saneada; exportação anterior apontou exposição de credencial e de chave do roteador. CI foi executada localmente. | Responsáveis verificam revogação/rotação de chaves antes de reutilizar ambiente afetado. Executar a CI remota quando o repositório tiver hospedagem autorizada. | G3 verifica higiene de segredos. G21 usa a revisão candidata verificada. |

## Método comum de execução

- Na abertura de cada gate, registrar regra, fronteira de confiança, componente responsável, entradas, estado final e um resultado concreto que reprovaria a entrega.
- Aplicar o padrão de engenharia de Eduardo inspirado em Akita. Reutilizar a camada que já possui a responsabilidade. Preservar compatibilidade de dados e caminhos de recuperação.
- Aplicar Canivete na revisão: construir o menor contraexemplo capaz de desmentir o aceite. Aplicar teste-fase ao fechar: executar a matriz integral, confrontar os IDs e separar lógica, banco real, recibo do provedor e piloto.
- Os dez controles são ambiente reproduzível, início e parada de tentativas, contexto, ferramentas, memória, orquestração, permissões, avaliação do modelo, supervisão humana e rastreabilidade. Aplicá-los à fase pertinente.
- Base atual: cinco testes de fundação passaram; a regressão lógica reproduziu 331 resultados (261 riscos, 40 composições, sete leads, dez retenção e 13 smoke). Pareceres: 297 aprovações, 22 ressalvas e 12 limites. Nenhuma contagem substitui a prova específica da fase.
- Executar no clone da revisão candidata: `npm ci`, `npm test` e `python3 simulacao/aceite-logico/executar.py`. Para efeitos externos, acrescentar o ensaio próprio. Usar dados fictícios e recibos sanitizados por revisão e gate.
- P0 envolve duplicidade, perda, fraude, vazamento ou confirmação falsa. P1 envolve bloqueio ou operação incorreta recuperável. P2 envolve atraso ou degradação menor. P0/P1 aberto no escopo ou ausência da prova obrigatória impede o aceite correspondente. Registrar defeito, reproduzir, corrigir na camada dona, acrescentar regressão, repetir e reavaliar o avanço.

<a id="cronograma"></a>

## Cronograma único de execução

### Passo 01 — G0 — Plano e limites

**Situação.** Escopo do autônomo, matriz, responsabilidades, contrato n8n–API, critérios de retenção, avaliação e sequência documentados. Os itens internos G0-00 a G0-14 definem, respectivamente, base, ambiente, identidade, envelope, dono das transações, Evolution, Calendar, e-mail, avaliação da IA, recorte do piloto, responsáveis, recuperação, política de dados, rastreabilidade e revisão crítica. Itens 1–4 da auditoria concluídos no alcance registrado. Itens 5–9 têm as ressalvas da tabela de provedores. Item 10 resultou na liberação condicional da fundação.

### Passo 02 — G1 — Fundação local aceita

**Evidência de partida.** Repositório e clone reproduzível em `ed2d0ce`. Fastify serviu o painel e a prontidão do banco. API, n8n e PostgreSQL ficaram saudáveis, os dois acessos cruzados aos bancos foram recusados, a fixture sobreviveu ao reinício e ao restore isolado. Workflow indevidamente ativo reprovou o teste. CI remota aguarda hospedagem. A restauração da fixture não prova recuperação do domínio inteiro.

### Passo 03 — G2 — Persistência e invariantes do domínio

**Primeira ação.** Partir de um clone limpo da revisão aceita. Inspecionar o inicializador de papéis em `banco/`, conferir os bancos e volumes efetivos e abrir um PostgreSQL descartável da mesma versão. O bootstrap de G1 separa os bancos; G2 precisa de migrations que também funcionem em um volume já inicializado.

1. **Linha de base.** Confrontar o dicionário e os estados canônicos com as 12 entregas. Registrar para cada entidade a empresa, origem, chave, estado, vínculos e camada autorizada a escrever. Definir o mecanismo de versionamento e aplicação única das migrations antes de criar tabelas.
2. **Identidade e catálogo.** Criar empresas, configurações, contas de canal, profissionais, serviços, vínculo profissional–serviço, mapeamento de calendário e regras de disponibilidade. Usar referências compostas com empresa onde necessário. Prever fuso IANA e validade de serviço sem destruir reservas antigas.
3. **Leads e segurança.** Criar leads com UUID estável, telefone normalizado e unicidade dentro do escopo aprovado. Criar a tabela central no banco de negócio com as mesmas informações e uma coluna adicional de origem autenticada. Isolar permissões; usar operação transacional comum para cadastro, atualização e espelho.
4. **Conversa e ingestão.** Criar conversas, mensagens e lotes. Distinguir entrada e saída, ID externo e ID da tentativa, estado, erro, horário de recepção e correlação. Cada mensagem pertence a uma conversa do mesmo negócio; uma posse vencida não conclui um lote reassumido.
5. **Reserva e mudança.** Persistir escolha, identidade da operação, revisão, vínculo com lead, serviço, calendário, intervalo e referência externa. Distinguir estado da reserva da resposta ao lembrete. Registrar o intervalo antes de liberar efeito ao adaptador. Preservar a identidade ao remarcar.
6. **Concorrência.** Na transação, arbitrar o limite de duas reservas por negócio e número mesmo se o número usar dois calendários. Proteger intervalos sobrepostos no calendário, incluindo bloqueios e operações de desfecho incerto. Contar as ocupações pendentes que poderiam virar uma terceira reserva. Definir quando uma reconciliação autoriza liberar a ocupação.
7. **Demais estados persistentes.** Modelar espera e sua oferta vigente, lembretes, handoffs, consentimento, auditoria e trabalho de saída. Preservar revisão, destino autorizado, identidade e resultado da entrega. Manter o armazenamento de mensagens e operações recuperável após interrupção.
8. **Preparação das provas.** Usar negócios fictícios A e B, mesmo telefone nas duas empresas, dois serviços e intervalos parcialmente sobrepostos. Rodar disputas com duas conexões PostgreSQL independentes e uma barreira que sincronize as ações. Observar linhas, escopos e estados depois de ambos os commits ou rollbacks.
9. **Compatibilidade e recuperação.** Ensaiar criação do zero, atualização a partir da fundação de G1, repetição da aplicação, interrupção e retomada. Restaurar em volume explicitamente diferente e vazio. Confrontar chaves, paridade de campos, contagens e permissões após restore.
10. **Fechamento.** Publicar migrations e testes de integração reproduzíveis no projeto. Registrar revisão e evidência. G3 depende de integridade, concorrência e isolamento demonstrados no PostgreSQL. A prova da entrada real e da transação integrada ao webhook continua em G7.

| Contraprova de G2 | Evidência para aceitar | Condição de reprovação |
|---|---|---|
| Capturar A/B, eliminar A quando cabível, reentregar o evento antigo e recapturar A com uma mensagem nova. Inverter A e B. | UUID novo só na recaptura legítima. O sobrevivente conserva identidade, origem e todos os campos no espelho. | Reutilização do ID da outra empresa, ressurreição por replay ou divergência entre as duas linhas. |
| Falhar entre cadastro e espelho. Repetir depois de commit cuja confirmação se perdeu. | Falha anterior ao commit deixa zero gravações parciais; reentrega posterior ao commit converge para o registro original. | Lead órfão, mensagem dupla ou origem determinada pelo payload. |
| Ocupação 09h–10h contra 09h30–10h30, mesmo calendário. Repetir em calendário independente. | Um vencedor no intervalo conflitante; o calendário independente continua utilizável. | Duas ocupações conflitantes ou bloqueio global indevido. |
| Partir de uma reserva futura; disparar duas criações distintas simultâneas para o mesmo telefone e negócio. | Só uma criação adicional autorizada; total máximo dois. Outro negócio conserva limite próprio. | Verificações paralelas passam e criam uma terceira reserva. |
| Reassumir lote após expiração e tentar concluir com a posse antiga. | Só a tentativa vigente consegue concluir e preparar a saída. | Worker anterior sobrescreve a decisão. |
| Restaurar A e B em banco isolado. Tentar relacionar recurso de A ao de B. | Dados e paridade restaurados; privilégios e referências recusam vínculo cruzado. | Restore “verde” só por código de saída ou associação indevida aceita. |

### Passo 04 — G3 — Segurança, ambientes e credenciais

**Objetivo**

Separar ambientes e proteger identidade, credenciais e limites de confiança.

**Sequência**

1. Configurar local, integração, staging e piloto.
2. Configurar armazenamento de segredos.
3. Configurar credenciais do n8n.
4. Configurar credenciais Evolution.
5. Configurar credenciais Google.
6. Configurar credencial de e-mail.
7. Implementar autenticação e sessão.
8. Implementar vínculo usuário-empresa.
9. Validar origem do webhook.
10. Validar assinatura das chamadas n8n-API.
11. Configurar expiração, rotação e revogação.
12. Definir logs sem telefone, token ou mensagem integral.
13. Testar tenant forjado e acesso cruzado.

**Entregas**

- ambientes separados;
- credenciais externas;
- autenticação;
- política de logs;
- rotação;
- testes de segurança.

**Aceite**

- usuário sem sessão não acessa API privada;
- sessão revogada deixa de funcionar;
- webhook inválido é rejeitado;
- chamada interna vencida é rejeitada;
- segredo não aparece em exportação;
- usuário não escolhe empresa ou calendário pelo payload.

**Reprovação**

- credencial embutida no workflow;
- tenant aceito diretamente do corpo externo;
- token registrado em log;
- ambiente de teste usa produção por engano.

**Liberação**

G4 só começa com as fronteiras de confiança protegidas.

### Passo 05 — G4 — API, permissões e auditoria

**Objetivo**

Concentrar na API autorização, transação, idempotência, estados e auditoria.

**Sequência**

1. Implementar contexto autenticado.
2. Derivar empresa pelo vínculo do usuário ou da conta de canal.
3. Implementar autorização por recurso e ação.
4. Implementar comandos internos do n8n.
5. Validar assinatura, versão, expiração e correlação.
6. Implementar chaves idempotentes.
7. Implementar transições de mensagem, lote, reserva, handoff e preferência.
8. Implementar erros classificados.
9. Implementar consultas filtradas por empresa.
10. Implementar auditoria de alterações administrativas.
11. Implementar health e readiness.
12. Implementar relógio substituível para testes.

**Entregas**

- API base;
- comandos internos;
- autorização;
- transições;
- erros estruturados;
- correlação;
- auditoria.

**Aceite**

- API rejeita recurso de outra empresa;
- comando repetido retorna o resultado registrado;
- mesma chave com parâmetros diferentes gera conflito;
- cada escrita relevante possui autor e correlação;
- erro externo não vira sucesso;
- n8n não escreve diretamente no domínio.

**Reprovação**

- regra de negócio fica somente no prompt, frontend ou n8n;
- transação tem dois donos;
- chamada interna aceita autoridade enviada pelo modelo;
- consulta sem filtro de empresa.

**Liberação**

G5 só começa com a API capaz de proteger as operações do painel e dos workflows.

### Passo 06 — G5 — Painel operacional mínimo

**Objetivo**

Dar ao profissional o controle necessário sem criar uma central complexa.

**Requisito registrado para o contrato do painel (G5).** O titular deve poder conectar o Google via OAuth, visualizar a agenda e criar, editar ou remover bloqueios pelo painel. Cada bloqueio ocupa o intervalo correspondente no Google Calendar. O planejamento das telas, da navegação e das interações será retomado na revisão do contrato G5; o fluxo abaixo é referência inicial.

**Minha agenda no painel da NEXUS.** No primeiro acesso, “Conectar Google Agenda” abre o consentimento do Google e retorna ao painel para escolher o calendário autorizado. Depois, a mesma área abre a agenda da semana, com reservas, bloqueios e demais períodos ocupados identificados. O titular seleciona um intervalo ou toca em “Bloquear horário”, confere dia, início e fim e salva. Tocando em um bloqueio da NEXUS, pode alterar o período ou liberar o horário. Um conflito com reserva existente identifica o compromisso para o titular e preserva a reserva.

**Aceite no G21.** Bloquear quarta das 14h às 16h pelo celular. Conferir o evento ocupado no Calendar e pedir pelo WhatsApp um serviço de 45 minutos às 13h30. A sobreposição impede a oferta. Mover o bloqueio e depois removê-lo pelo painel; em cada etapa, conferir a disponibilidade atual. Bloqueios geram zero clientes agendados, reservas, lembretes ou confirmações de consulta. Se a integração falhar, o painel mostra a pendência e oferece reconexão quando necessária.

**Sequência**

1. Implementar login e logout.
2. Implementar sessão expirada.
3. Implementar visão do próprio negócio.
4. Implementar configuração básica.
5. Implementar consulta de reservas.
6. Implementar consulta de pendências.
7. Implementar fila de handoffs.
8. Implementar assumir conversa.
9. Implementar devolver conversa à IA.
10. Implementar estado de integração.
11. Implementar estados vazio, carregando, erro e sucesso.
12. Testar desktop e mobile.

**Entregas**

- painel mínimo;
- fila de handoff;
- reservas;
- pendências;
- estado de integração.

**Aceite**

- profissional entra e sai;
- painel mostra somente o próprio negócio;
- profissional assume conversa;
- IA para durante a posse humana;
- profissional devolve a conversa explicitamente;
- erro não aparece como lista vazia;
- nenhuma baixa de comparecimento é necessária.

**Reprovação**

- painel permite alterar outro negócio;
- handoff existe apenas como texto;
- operador não identifica motivo da transferência;
- configuração exige editar JSON do n8n.

**Liberação**

G6 só começa com o profissional capaz de operar a própria conta.

### Passo 07 — G6 — Cadastro do negócio

**Objetivo**

Substituir dados de demonstração por configuração autorizada.

**Sequência**

1. Cadastrar nome e dados básicos do negócio.
2. Cadastrar profissional.
3. Cadastrar serviço.
4. Definir duração.
5. Definir instruções autorizadas.
6. Associar serviço ao profissional.
7. Associar calendário Google.
8. Definir fuso.
9. Definir limite de duas reservas.
10. Definir política de cancelamento e remarcação.
11. Definir destino humano.
12. Verificar WhatsApp pessoal e e-mail.
13. Definir horário do resumo.
14. Publicar configuração somente quando completa.

Em “Horários de atendimento”, o titular salva dias da semana, faixas de trabalho e passo entre sugestões, por exemplo 15 ou 30 minutos. A duração pertence ao serviço. A rotina semanal define os horários elegíveis; exceções pontuais são administradas em Minha agenda.

**Entregas**

- configuração do autônomo;
- catálogo;
- calendário;
- políticas;
- destinos verificados;
- versão ativa.

**Aceite**

- autônomo configura um serviço e uma agenda;
- serviço incompleto não fica ativo;
- calendário de outra empresa é rejeitado;
- configuração alterada gera nova versão;
- agente lê dados cadastrados;
- nenhum dado do Dr. João ou do exemplo Bruno permanece.

**Reprovação**

- prompt ainda contém dados fixos;
- agenda é escolhida pelo modelo;
- destino não foi verificado;
- configuração incompleta fica ativa.

**Liberação**

G7 só começa com um negócio configurado e utilizável.

### Passo 08 — G7 — Contrato 01, entrada WhatsApp

**Objetivo**

Receber, validar, normalizar e persistir cada evento uma única vez.

**Sequência**

1. Receber evento Evolution.
2. Validar instância e origem.
3. Validar tipo e corpo.
4. Extrair número, nome, ID externo e conteúdo.
5. Ignorar grupo conforme política.
6. Ignorar mensagens próprias do agente.
7. Identificar operador humano sem iniciar IA.
8. Resolver empresa pela conta autenticada.
9. Criar ou atualizar o lead e espelhar sua linha em `nexus.lead_captures` na mesma transação da API.
10. Inserir mensagem com chave única.
11. Registrar correlação.
12. Solicitar processamento persistente.
13. Responder ao webhook somente após o commit.

**Entregas**

- entrada normalizada;
- lead;
- mensagem;
- deduplicação;
- solicitação de processamento.

**Aceite**

- evento válido cria uma mensagem;
- reentrega do mesmo ID não cria outra;
- mensagem própria não inicia agente;
- tenant desconhecido é rejeitado;
- falha de banco preserva reentrega segura;
- conteúdo bruto não vaza no log.

#### G7 — Captura de leads na tabela central da NEXUS

**Finalidade e alcance.** Cada lead captado por um agente do cliente gera uma cópia de segurança identificável pela NEXUS. A unidade copiada é o cadastro em `leads`, incluindo campos opcionais quando preenchidos. O conteúdo das conversas, fotos e mensagens pertence às respectivas tabelas. O esquema exato e a coluna extra `capture_origin_id` estão em `modelo-dados-nexus-ia-mvp#4.9 `leads``.

**Execução planejada**

1. Resolver empresa e conta do agente pelo vínculo autenticado da instância WhatsApp. Rejeitar uma conta desconhecida ou uma origem incompatível antes de gravar.
2. Na operação de persistência do lead, usar os valores efetivamente salvos, inclusive seu UUID e os campos nulos. Gravar esses mesmos valores na tabela central e fixar `capture_origin_id` na primeira captura. Mensagens posteriores e alterações autorizadas atualizam a linha existente, preservando a origem. Reutilizar essa operação nas fases que alterarem o cadastro do lead.
3. Confirmar o webhook depois de concluir a transação que inclui lead, cópia, mensagem e conversa. Se a cópia falhar, desfazer a tentativa inteira. Se a resposta se perder após o commit, a reentrega localiza o registro existente. O trabalho cabe à API e ao PostgreSQL dentro do fluxo de entrada atual.
4. Restringir a tabela central ao serviço autorizado e à operação de segurança da NEXUS. A área do cliente continua consultando seus próprios leads. Aplicar o G0-12 às duas representações, inclusive após restauração.

**Aceite previsto com dados fictícios**

| Caso | Ação | Evidência para liberar |
|---|---|---|
| G7-L01 | Capturar o primeiro lead com nome e outro campo opcional ausente | Uma linha em cada tabela. Comparação coluna a coluna idêntica, inclusive nulos. A única coluna adicional identifica a conta autenticada e resolve o cliente correto. |
| G7-L02 | Reentregar o mesmo evento em paralelo e depois receber outra mensagem do contato com nome corrigido | Uma cópia por lead. O novo nome aparece nas duas linhas; ID, instante de criação e origem permanecem estáveis. |
| G7-L03 | Usar o mesmo telefone em dois agentes de clientes distintos | Dois leads e duas cópias, cada uma com sua origem. Filtrar por origem na operação autorizada da NEXUS retorna apenas os leads daquele agente. |
| G7-L04 | Forçar falha na gravação da cópia; depois perder a resposta de uma tentativa já confirmada no banco | Na primeira tentativa, zero gravações parciais. Após recuperação e reentrega, um lead, uma cópia e uma mensagem. |
| G7-L05 | Informar a origem de outro cliente no evento, enviar eco do agente e tentar ler a tabela pelo perfil do cliente | Nenhuma atribuição indevida ou captura por eco. O perfil do cliente não consegue consultar a tabela central. |
| G7-L06 | Aplicar correção ou eliminação cabível em G0-12 e exercitar restauração | A consulta autorizada confirma a mudança nas duas representações antes da reabertura. |
| G7-L07 | Capturar o mesmo contato em A e B, excluir um cadastro, reapresentar a mensagem antiga e recapturar por novo evento. Inverter a origem excluída. | O replay preserva a exclusão. A recaptura gera UUID novo e estável; cadastro e espelho do outro negócio preservam ID, origem e conteúdo. |

O aceite do G7 exige evidência dos casos do seu escopo no PostgreSQL de teste. Uma cópia órfã, duplicada, desatualizada ou atribuída ao agente errado reprova a fase.

**Reprovação**

- duplicata gera resposta;
- resposta HTTP ocorre antes da persistência;
- fromMe vira novo atendimento;
- telefone externo escolhe empresa.

**Liberação**

G8 só começa com entrada persistente e idempotente.

### Passo 09 — G8 — Contrato 02, agrupamento e buffer

**Objetivo**

Agrupar mensagens consecutivas sem perder dados ou permitir processamento concorrente.

**Sequência**

1. Receber solicitação de processamento.
2. Aguardar a janela configurada.
3. Buscar trabalho vencido.
4. Adquirir lock por empresa e conversa.
5. Revalidar modo humano.
6. Selecionar mensagens elegíveis.
7. Ordenar por horário e ID interno.
8. Criar lote e tentativa.
9. Persistir posse e vencimento.
10. Entregar identificadores ao contrato 03.
11. Recuperar lotes vencidos.
12. Liberar mensagens somente após decisão persistida.

**Entregas**

- buffer persistente;
- lote;
- tentativa;
- lock;
- recuperador.

**Aceite**

- mensagens rápidas formam um lote;
- mensagem posterior entra no próximo lote;
- dois executores não processam a mesma conversa;
- queda antes do agente permite retomada;
- mensagem não é apagada;
- handoff invalida processamento automático.

**Reprovação**

- buffer depende apenas de Wait;
- lote antigo conclui depois de perder posse;
- falha apaga mensagem;
- duas respostas saem do mesmo lote.

**Liberação**

G9 só começa com lote confiável e recuperável.

### Passo 10 — G9 — Contrato 03, decisão do agente

**Objetivo**

Interpretar a mensagem com contexto mínimo e produzir uma proposta validável.

**Sequência**

1. Carregar configuração vigente.
2. Carregar serviço e profissional autorizados.
3. Carregar lead e histórico necessário.
4. Carregar reserva relacionada quando necessário.
5. Carregar consentimento e modo humano.
6. Montar contexto limitado.
7. Chamar modelo com prompt versionado.
8. Validar schema de saída.
9. Validar intenção.
10. Validar IDs contra empresa.
11. Validar limite e pré-condições.
12. Persistir decisão e próxima intenção.
13. Encerrar lote após o encaminhamento persistido.

**Entregas**

- prompt universal;
- template configurável;
- schema de decisão;
- casos de avaliação;
- decisão persistida.

**Aceite**

- dúvida administrativa gera resposta;
- dado faltante gera pergunta;
- agendamento gera intenção, não evento;
- baixa confiança abre handoff;
- ID externo é rejeitado;
- conversa humana não chama modelo;
- JSON inválido não chega ao efeito;
- decisão repetida não chama modelo novamente.

**Reprovação**

- modelo escolhe calendário;
- texto confirma reserva inexistente;
- prompt contém dados de demonstração;
- saída inválida é aceita silenciosamente;
- modelo recebe segredo ou dados fora do escopo.

**Liberação**

G10 só começa com decisão estruturada e validada.

### Passo 11 — G10 — Contrato 04, saída de mensagens

**Objetivo**

Enviar mensagens autorizadas ao cliente e ao profissional, com estado próprio por canal.

**Sequência**

1. Receber intenção persistida.
2. Carregar destinatário do servidor.
3. Validar finalidade e preferência.
4. Validar modo humano.
5. Criar chave local de envio.
6. Persistir partes se a mensagem exigir divisão.
7. Enviar WhatsApp ou e-mail pelo adaptador correto.
8. Persistir recibo.
9. Diferenciar aceito, entregue, falho e incerto.
10. Bloquear retry cego.
11. Disponibilizar pendência para reconciliação.

**Entregas**

- saída WhatsApp;
- saída e-mail;
- chaves de envio;
- recibos;
- pendências.

**Aceite**

- resposta curta gera um envio;
- aviso ao profissional usa destino verificado;
- reexecução não duplica envio aceito;
- timeout fica pendente;
- mensagem automática perde validade no handoff;
- fragmentos preservam ordem;
- e-mail e WhatsApp possuem estados independentes.

**Reprovação**

- destino vem do payload;
- resultado incerto vira sucesso;
- retry gera duplicidade;
- e-mail habilitado envia para endereço não verificado.

**Liberação**

G11 só começa com saída observável e recuperável.

### Passo 12 — G11 — Contrato 05, disponibilidade

**Objetivo**

Consultar horários autorizados sem criar reserva.

**Sequência**

1. Receber serviço e preferência persistidos.
2. Resolver profissional e calendário no servidor.
3. Consultar disponibilidade Google.
4. Aplicar duração do serviço.
5. Aplicar fuso do negócio.
6. Remover horários ocupados.
7. Criar token de opção.
8. Definir validade da opção.
9. Persistir fotografia.
10. Criar resposta pendente.
11. Enviar opções pelo contrato 04.

**Entregas**

- consulta;
- opções;
- token;
- expiração;
- resposta.

**Aceite**

- horário ocupado não aparece;
- calendário errado não é consultado;
- consulta não ocupa vaga;
- opções expiram;
- repetição dentro da validade retorna a mesma fotografia;
- indisponibilidade não vira erro silencioso.

**Reprovação**

- calendar ID vem do modelo;
- fuso do executor substitui fuso do negócio;
- consulta cria evento;
- disponibilidade incompleta é afirmada como livre.

**Liberação**

G12 só começa com opções identificáveis e temporárias.

### Passo 13 — G12 — Contrato 06, criação da reserva

**Objetivo**

Criar uma única reserva após confirmação explícita.

**Sequência**

1. Receber opção e confirmação do cliente.
2. Confirmar número de origem.
3. Revalidar token e validade.
4. Revalidar serviço, profissional e calendário.
5. Adquirir controle por empresa e número.
6. Contar reservas futuras e criações incertas.
7. Recusar a terceira reserva antes do Calendar.
8. Proteger intervalo do calendário.
9. Reconsultar disponibilidade.
10. Persistir estado creating.
11. Criar evento Google.
12. Persistir ID externo e recibo.
13. Marcar confirmed.
14. Criar aviso ao cliente.
15. Criar aviso ao profissional.
16. Liberar saídas para o contrato 04.

**Entregas**

- reserva;
- evento Google;
- vínculo externo;
- avisos;
- limite por número.

**Aceite**

- confirmação explícita cria evento correto;
- duas reservas futuras são permitidas;
- terceira é recusada antes do Calendar;
- duas confirmações simultâneas criam somente uma nova reserva;
- reserva tem recibo externo;
- falha no aviso não altera a reserva;
- mesmo número em outro negócio possui limite independente.

**Reprovação**

- evento criado sem confirmação;
- terceira reserva criada;
- timeout cria evento duplicado;
- aviso de sucesso sai antes da confirmação do Calendar;
- agenda de outro profissional é usada.

**Liberação**

G13 só começa com criação idempotente, limitada e confirmável.

### Passo 14 — G13 — Contrato 07, cancelamento

**Objetivo**

Cancelar somente a reserva selecionada pelo número que a criou.

**Sequência**

1. Receber pedido do WhatsApp.
2. Identificar número de origem.
3. Buscar reservas desse número na empresa.
4. Se houver mais de uma, apresentar opções sem expor dados excessivos.
5. Receber seleção explícita.
6. Revalidar titularidade pelo número.
7. Revalidar estado e horário.
8. Reconsultar evento Google.
9. Cancelar evento.
10. Persistir recibo.
11. Marcar reserva cancelled.
12. Invalidar lembrete.
13. Liberar capacidade.
14. Acionar lista de espera após o commit.
15. Avisar cliente e profissional.

**Entregas**

- cancelamento;
- liberação;
- invalidação de lembrete;
- aviso;
- evento de vaga.

**Aceite**

- número de origem cancela a própria reserva;
- outro número não recebe detalhes;
- reserva já cancelada retorna resultado existente;
- cancelamento libera capacidade;
- lembrete pendente é bloqueado;
- vaga pode seguir para espera.

**Reprovação**

- nome ou ID digitado autoriza alteração;
- cancelamento de terceiro chama Google;
- evento removido sem recibo;
- lembrete continua ativo.

**Liberação**

G14 só começa com cancelamento verificável e autorização pelo canal de origem.

### Passo 15 — G14 — Contrato 08, remarcação

**Objetivo**

Trocar o horário sem perder o compromisso original ou criar duplicidade lógica.

**Sequência**

1. Identificar o número de origem.
2. Selecionar a reserva.
3. Apresentar horários novos.
4. Receber escolha explícita.
5. Revalidar titularidade e limite.
6. Criar operação vinculada ao compromisso original.
7. Reconsultar o novo intervalo.
8. Criar novo evento.
9. Persistir novo recibo.
10. Cancelar evento antigo.
11. Persistir cancelamento antigo.
12. Vincular original e substituto.
13. Invalidar lembrete antigo.
14. Criar lembrete novo.
15. Avisar cliente e profissional.

**Entregas**

- operação de troca;
- vínculo original-substituto;
- novo evento;
- estado recuperável.

**Aceite**

- novo evento confirma antes do antigo ser removido;
- falha na criação mantém original ativo;
- falha no cancelamento antigo abre pendência;
- remarcação conta como uma reserva;
- repetição não cria nova troca;
- somente número original pode remarcá-la.

**Reprovação**

- antigo é apagado antes de novo ser confirmado;
- falha parcial fica sem estado;
- duas reservas lógicas aparecem;
- número diferente altera o compromisso.

**Liberação**

G15 só começa com troca recuperável e sem duplicidade.

### Passo 16 — G15 — Contrato 09, lista de espera

**Objetivo**

Preencher vaga liberada sem criar reserva sem confirmação.

**Sequência**

1. Receber evento de vaga liberada.
2. Identificar empresa, serviço, profissional e intervalo.
3. Selecionar clientes elegíveis.
4. Ordenar por prioridade e entrada.
5. Adquirir vaga e candidato.
6. Criar oferta única.
7. Definir prazo.
8. Avisar pelo contrato 04.
9. Receber aceite ou recusa.
10. Revalidar token.
11. Reaplicar limite de duas reservas.
12. Encaminhar aceite ao contrato 06.
13. Expirar oferta vencida.
14. Passar ao próximo candidato quando necessário.

**Entregas**

- fila;
- prioridade;
- oferta;
- token;
- expiração;
- encaminhamento.

**Aceite**

- vaga possui uma oferta ativa;
- candidato é compatível;
- oferta repetida não duplica;
- aceite vencido não cria evento;
- limite de duas reservas é aplicado;
- conflito preserva a fila.

**Reprovação**

- oferta sem vaga;
- dois clientes recebem a mesma vaga como confirmada;
- aceite cria evento diretamente;
- terceiro compromisso é criado.

**Liberação**

G16 só começa com espera controlada e dependente do contrato 06.

### Passo 17 — G16 — Contrato 10, lembretes

**Objetivo**

Enviar lembrete somente para reservas vigentes.

**Sequência**

1. Disparar pelo relógio configurado.
2. Buscar reservas confirmadas na janela.
3. Verificar consentimento.
4. Verificar evento Google.
5. Ignorar canceladas e remarcadas.
6. Criar intenção única de lembrete.
7. Enviar pelo contrato 04.
8. Persistir resultado.
9. Interpretar resposta do cliente pelo atendimento.
10. Encaminhar confirmar, cancelar ou remarcar.

**Entregas**

- rotina de lembrete;
- chave por reserva e janela;
- aviso;
- resposta encaminhada.

**Aceite**

- reserva vigente recebe um lembrete;
- cron repetido não duplica;
- cancelada não recebe;
- remarcada usa novo horário;
- resposta SIM registra intenção de confirmação;
- falha fica pendente.

**Reprovação**

- lembrete usa horário antigo;
- cancelamento não bloqueia envio;
- presença é afirmada sem prova;
- cron cria duas mensagens.

**Liberação**

G17 só começa com comunicação temporal segura.

### Passo 18 — G17 — Contrato 11, atendimento humano

**Objetivo**

Permitir que o profissional assuma sem disputar a conversa com a IA.

**Sequência**

1. Identificar pedido de humano, baixa confiança, assunto proibido ou falha.
2. Persistir handoff.
3. Alterar conversa para human.
4. Invalidar decisão automática pendente.
5. Avisar cliente.
6. Mostrar fila ao profissional.
7. Registrar assunção.
8. Permitir resposta humana.
9. Encerrar ou devolver a conversa.
10. Liberar nova decisão automática somente após retorno explícito.

**Entregas**

- handoff;
- fila;
- bloqueio;
- assunção;
- retomada.

**Aceite**

- profissional recebe a conversa;
- IA para enquanto human;
- mensagem humana não gera loop;
- saída automática pendente é invalidada;
- retomada é explícita;
- operador e instante ficam registrados.

**Reprovação**

- IA responde depois da assunção;
- handoff é somente mensagem;
- qualquer usuário assume conversa;
- retorno automático ocorre sem ação explícita.

**Liberação**

G18 só começa com posse humana funcional.

### Passo 19 — G18 — Contrato 12, consentimento

**Pendência de produto.** Eduardo decide o procedimento de encerramento do serviço pelo profissional. Proposta, efeitos esperados e critério de aceite constam em `auditoria-final-planejamento-matriz-universal#Decisão de produto pendente antes do piloto`.

**Objetivo**

Informar a identidade da IA e respeitar o comando de saída.

**Sequência**

1. Definir finalidades de conversa e lembrete.
2. Informar identidade da IA conforme política.
3. Registrar versão apresentada.
4. Receber concessão ou revogação.
5. Registrar origem, finalidade e instante.
6. Processar comando SAIR.
7. Bloquear saídas futuras da finalidade revogada.
8. Preservar histórico.
9. Reativar somente por escolha explícita.

**Entregas**

- preferência;
- versão de divulgação;
- bloqueio;
- reativação;
- auditoria.

**Aceite**

- cliente sabe que fala com IA;
- SAIR bloqueia a finalidade;
- mensagem pendente é cancelada;
- histórico não é apagado;
- nova autorização exige ação explícita;
- preferência não atravessa empresas.

**Reprovação**

- IA continua enviando após SAIR;
- silêncio é tratado como aceite;
- versão apresentada não é registrada;
- preferência de um número altera outro negócio.

**Liberação**

G19 só começa com controle de comunicação automática.

### Passo 20 — G19 — Contrato 13, resumo diário

**Objetivo**

Entregar ao profissional um relatório automático e útil sem exigir baixa manual.

**Sequência**

1. Disparar no horário configurado.
2. Calcular janela no fuso do negócio.
3. Selecionar reservas criadas no período.
4. Selecionar horários e situação vigente.
5. Separar cancelamentos e remarcações.
6. Contar clientes distintos.
7. Contar reservas que continuam marcadas.
8. Gerar lista mínima de nomes e horários autorizados.
9. Persistir fotografia.
10. Criar entrega por WhatsApp, e-mail ou ambos.
11. Reexecutar sem duplicar fotografia.
12. Marcar falha de canal sem apagar o resumo.

**Entregas**

- fotografia diária;
- lista;
- totais;
- saída WhatsApp;
- saída e-mail;
- estado por canal.

**Aceite**

- resumo usa o fuso correto;
- Ana com duas reservas conta uma cliente e duas reservas;
- cancelamento permanece visível e sai do total vigente;
- remarcação aparece uma vez no novo horário;
- dia vazio retorna zero com fonte consultada;
- falha de banco não produz zero falso;
- canal desativado não gera erro indevido;
- resumo de uma empresa não mistura outra.

**Reprovação**

- relatório exige confirmação de comparecimento;
- profissional precisa preencher presença;
- falha vira zero;
- resumo parcial é enviado como final;
- e-mail ou WhatsApp recebe dados de outra empresa.

**Liberação**

G20 só começa com relatório útil e conferível.

### Passo 21 — G20 — Contrato 14, indicadores e auditoria

**Objetivo**

Produzir indicadores básicos e localizar inconsistências sem corrigir o domínio silenciosamente.

**Sequência**

1. Definir janela e escopo.
2. Calcular mensagens recebidas.
3. Calcular leads criados.
4. Calcular reservas confirmadas.
5. Calcular cancelamentos.
6. Calcular remarcações.
7. Calcular vagas e ofertas.
8. Calcular lembretes e respostas.
9. Calcular handoffs.
10. Calcular falhas pendentes.
11. Registrar snapshot idempotente.
12. Detectar inconsistências.
13. Registrar achado estável.
14. Exigir ação operacional para fechamento.
15. Não alterar reserva automaticamente.

**Entregas**

- indicadores básicos;
- snapshot;
- reconciliação;
- achados;
- histórico;
- runbook.

**Aceite**

- indicadores são reproduzíveis;
- reexecução não duplica snapshot;
- filtros respeitam empresa e período;
- achado não altera negócio;
- reserva incerta é localizada;
- falha de leitura não vira zero;
- relatório e banco podem ser comparados.

**Reprovação**

- métrica mistura empresas;
- achado corrige agenda sozinho;
- snapshot parcial é final;
- não existe procedimento para pendência.

**Liberação**

G21 só começa com indicadores e reconciliação operacionais.

### Passo 22 — G21 — Integração, segurança e recuperação

**Objetivo**

Provar que as partes funcionam juntas, incluindo falhas que não aparecem em testes isolados.

**Sequência**

1. Criar fixtures do autônomo e empresas isoladas.
2. Configurar número, Calendar e e-mail de teste.
3. Executar primeiro contato.
4. Executar mensagens rápidas.
5. Executar dúvida administrativa.
6. Executar consulta de horário.
7. Executar duas reservas.
8. Tentar terceira reserva.
9. Executar cancelamento.
10. Executar remarcação.
11. Executar lista de espera.
12. Executar lembrete.
13. Responder SIM.
14. Executar handoff.
15. Executar SAIR.
16. Gerar resumo.
17. Reentregar mensagem.
18. Concorrer pela mesma vaga.
19. Interromper após Calendar e antes do aviso.
20. Interromper durante o envio.
21. Testar acesso cruzado.
22. Restaurar backup.
23. Reexecutar pendências.

**Entregas**

- relatório integrado;
- testes de segurança;
- testes de recuperação;
- evidências por provedor;
- lista de defeitos;
- decisão de release.

**Aceite**

- uma jornada completa termina sem edição manual no banco;
- reserva confirmada tem evento;
- aviso falho não cria nova reserva;
- terceira reserva é recusada;
- outro número não altera reserva;
- handoff bloqueia IA;
- resumo confere com a agenda;
- backups restauram;
- todos os P0 e P1 estão fechados.

**Reprovação**

- duplicidade de evento;
- perda de mensagem;
- vazamento entre empresas;
- confirmação sem evidência;
- pendência sem responsável;
- recuperação exige repetir efeito externo.

**Liberação**

G22 só começa com release candidata e operação reversível.

### Passo 23 — G22 — Piloto e decisão de publicação

**Verificação antes da operação real.** Exercitar em teste o procedimento de encerramento do serviço aprovado em G18, inclusive com lembrete já enfileirado e outra empresa ativa. Registrar evidência do destino das reservas, dos envios e dos dados conforme a decisão. Enquanto a política estiver em aberto, o aceite do piloto permanece pendente.

**Objetivo**

Usar a Matriz Universal com Eduardo e decidir se o produto está pronto para continuar em operação.

**Sequência**

1. Configurar Eduardo como titular do negócio.
2. Configurar serviços de limpeza e jardinagem.
3. Configurar uma agenda Google.
4. Configurar WhatsApp pessoal e e-mail opcional.
5. Definir destino de handoff.
6. Ativar somente os caminhos aceitos.
7. Usar conversas reais em volume controlado.
8. Observar respostas, reservas, cancelamentos e remarcações.
9. Observar avisos individuais.
10. Observar resumo diário.
11. Registrar falhas sem alterar escopo silenciosamente.
12. Reconciliar pendências.
13. Medir trabalho manual exigido do autônomo.
14. Comparar resultados com critérios de negócio.
15. Decidir publicar, corrigir, pausar ou retornar.

**Entregas**

- registro do piloto;
- incidentes;
- evidências técnicas;
- evidências operacionais;
- decisão de publicação;
- backlog de evolução.

**Aceite**

- Eduardo consegue trabalhar sem abrir o n8n;
- cliente consegue concluir atendimento pelo WhatsApp;
- reserva aparece no Calendar;
- aviso chega ao canal configurado;
- resumo chega sem preenchimento manual;
- falhas ficam localizáveis;
- nenhum P0 ou P1 permanece;
- decisão de publicação é registrada.

**Reprovação**

- profissional precisa corrigir banco;
- sistema exige controle manual de comparecimento;
- reserva ou aviso duplica;
- resumo contém dados errados;
- handoff não funciona;
- pendência não possui ação segura.

**Liberação**

Resultado final

- publicar a release aceita;
- corrigir e repetir a fase necessária;
- pausar mantendo dados e evidências;
- retornar à última versão estável.

<a id="publicacao"></a>

## Decisões de implementação nos gates responsáveis

| Gate | Decisão e ação | Prova esperada |
|---|---|---|
| G3/G4 | Segregar chaves e sessões por ambiente, executor e empresa. Aplicar envelope v1 assinado, vínculo ativo, proteção contra repetição e rotação por identificador. | Mesmo comando reenviado com nova tentativa retoma a operação; mesma chave com outros argumentos gera conflito. Acesso revogado antes de entrega impede exportação. |
| G5 | Incorporar a proposta da tela **Conexões** no painel mínimo. Google mostra conta e agenda selecionadas; WhatsApp mostra QR privado, expiração e estado confirmado pela Evolution. | O titular identifica o canal que requer intervenção e consegue reconectá-lo. Um canal pendente não impede configurar o outro. Chaves e tokens permanecem no servidor. |
| G5/G11 | Em **Minha agenda**, o titular vê compromissos e cria, move ou remove um bloqueio pontual. Mapear para evento ocupado com título “Indisponível” e ID privado. | Um bloqueio entra no free/busy, não entra em resumo/lembrete, não apaga evento particular. Resultado externo incerto mantém os intervalos protegidos. |
| G6/G9 | Aprovar cadastro e linguagem do piloto; fixar versão de dados, modelo e prompt, medir intenção, custo, latência e abandono. Engenharia mede; Eduardo decide teto econômico e condição de pausa antes do uso real. | Pedido por fotografia sem orçamento final autorizado gera oferta de vistoria. Medir separadamente erro de interpretação e ação indevida que a API evitou. |
| G10/G17 | Verificar destino e revisão imediatamente antes do envio. Definir transição de entrega incerta, limite das tentativas e responsável pela exceção. | Erro após aceite não dispara reenvio cego. Mudança para humano interrompe automação aplicável já em fila. |
| G11–G16 | Configurar expediente, preferências, validade e prioridade da oferta, antecedência e fuso do lembrete. Separar parâmetros configuráveis das regras fixas de autorização. | Para aceite simultâneo ou vencido, contar reservas e verificar calendário final. Conflito por alteração manual é registrado e reconciliado. |
| G18 | Eduardo decide política de encerramento do serviço. A proposta interrompe automação e filas de A, preserva reservas confirmadas no Google e aplica a política de dados aos registros locais e centrais. Fundamentar retenção, correção, exportação e eliminação cabível. | Desativar A com lembrete pendente e B operando. Conferir evento, supressão do envio e isolamento, inclusive após restore. |
| G19/G20 | Definir hora de corte e destino verificado. Contar na mesma fotografia clientes distintos e reservas mantidas. | Ana agenda duas vezes e remarca uma. B cancela. Conferir nomes, horários, estados e totais, além de dia vazio e erro de consulta. |
| G21/G22 | Escolher ambiente real, volume inicial, disponibilidade suportada e contingência. Medir custo, esforço do titular, falhas, tempo de recuperação e perda de dados observada. Eduardo decide publicar, corrigir, pausar ou retornar. | Vincular revisão, configuração, workflows, evidências, rollback e decisão à mesma candidata. Canais e usos de dados habilitados têm evidência e responsável. |

### Ensaio decisivo da candidata

Ana recebe uma única oferta vigente e envia duas confirmações com IDs distintos. O Google grava o evento e sua resposta se perde. A notificação ao profissional também falha. Na recuperação, consultar o evento pelo ID persistido, conferir o negócio e o horário, concluir a mesma reserva e deixar somente o aviso afetado em recuperação. Recontar: **uma operação de criação, um evento externo, uma reserva confirmada e uma entrada correspondente no resumo**. Usar recibos distintos da confirmação ao cliente e do aviso ao titular. Repetir com outro negócio ativo e confirmar que ele preserva seus registros.

### Fontes de execução

- No repositório: `README.md` (comandos atuais), `AGENTS.md` (critério de trabalho), `MATRIZ-UNIVERSAL-NEXUS-IA.md` (histórico exportado em 11/12), `simulacao/matriz-testes-serial-matriz-universal.md` (261 riscos), `simulacao/aceite-logico/resultado.json` (resultados individuais).
- No Segundo Cérebro, em `projects/`: `cronograma-serial-execucao-matriz-universal.md` (sequência, rastreabilidade e último aceite), `auditoria-final-planejamento-matriz-universal.md` (pendências e exceções), `modelo-dados-nexus-ia-mvp.md` (dicionário e estados), `auditoria-canivete-g0-00-a-g0-06.md` (envelope v1), `contrato-g0-06-google-calendar.md`, `contrato-g0-07-email.md` e `estrategia-testes-matriz-universal.md`.
- Recibos locais da fundação em `~/.local/state/nexus-matriz/evidencias/ed2d0ce/G1/`. O fechamento de G2 terá revisão e recibos próprios.
