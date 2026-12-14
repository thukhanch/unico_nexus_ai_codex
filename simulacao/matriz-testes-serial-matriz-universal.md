# Matriz serial de testes — NEXUS IA Matriz Universal
#nexus-ia #matriz-universal #testes #mvp #planejamento

> Atualização de 08/12/2026. Execução lógica individual, ressalvas e evidência por ID em [[projects/ensaio-logico-integral-matriz-universal]]. Esta atualização sucede as contagens históricas de execução anteriores.

> Status: planejamento G0. Nenhum teste real de provedor foi executado.
> A simulação anterior cobre somente os 13 smoke tests da lógica central.

## Regra de leitura

Cada linha representa um cenário de teste. O teste só passa quando o comportamento observado e o estado persistido corresponderem ao controle indicado. P0 e P1 bloqueiam avanço quando falham.

## Testes numerados

### Entrada pelo WhatsApp

Responsável lógico: W1 Atendimento + API de ingestão segura.

1. **Teste 001** — Webhook recebido sem message_id — impede idempotência. P0
2. **Teste 002** — Webhook duplicado — gera atendimento ou resposta repetida. P0
3. **Teste 003** — Webhook recebido fora de ordem — contexto incorreto. P1
4. **Teste 004** — Mensagem enviada pelo próprio sistema entrando novamente no agente — loop de resposta. P0
5. **Teste 005** — Número recebido em formato diferente — cliente duplicado ou reserva não localizada. P1
6. **Teste 006** — Mensagem de grupo processada como conversa individual — exposição ou agendamento indevido. P0
7. **Teste 007** — Evento de status tratado como mensagem nova — atendimento falso. P1
8. **Teste 008** — Tipo de mensagem não suportado — silêncio ou resposta errada. P1
9. **Teste 009** — Conteúdo vazio — agente chamado sem informação útil. P2
10. **Teste 010** — Payload malformado — workflow interrompido. P1
11. **Teste 011** — Evento de outra instância — atendimento no negócio errado. P0
12. **Teste 012** — Mensagem de número bloqueado — operação indevida. P1
13. **Teste 013** — Mensagem recebida durante manutenção — perda ou atraso. P1

### Evolution API e WhatsApp

Responsável lógico: W1 Atendimento e W2 Saída de mensagens + API de recibos.

14. **Teste 014** — Instância desconectada — mensagens deixam de entrar ou sair. P1
15. **Teste 015** — Token inválido — chamadas rejeitadas. P1
16. **Teste 016** — API indisponível — atendimento interrompido. P1
17. **Teste 017** — Timeout após o WhatsApp aceitar a mensagem — retry pode duplicar envio. P0
18. **Teste 018** — Recibo de envio atrasado — estado permanece pendente. P1
19. **Teste 019** — Mensagem aceita pelo provedor e não entregue ao destinatário — falsa percepção de entrega. P1
20. **Teste 020** — Número do profissional inválido — aviso não chega. P1
21. **Teste 021** — Número do cliente inválido — resposta falha. P1
22. **Teste 022** — Limite de envio atingido — avisos atrasados ou rejeitados. P1
23. **Teste 023** — Mudança de payload da Evolution — parser quebra. P1
24. **Teste 024** — Webhook desativado ou alterado — mensagens deixam de ser recebidas. P1
25. **Teste 025** — Instância trocada sem atualização da configuração — eventos vinculados ao negócio errado. P0
26. **Teste 026** — Status fromMe ausente ou interpretado incorretamente — loop ou duplicidade. P0

### n8n e orquestração

Responsável lógico: Todos os workflows + contratos de execução persistidos.

27. **Teste 027** — Duas execuções processando a mesma conversa — resposta duplicada. P0
28. **Teste 028** — Retry após timeout sem chave idempotente — reserva ou aviso duplicado. P0
29. **Teste 029** — Execução interrompida durante o buffer — mensagem presa. P1
30. **Teste 030** — Workflow desativado — atendimento parado. P1
31. **Teste 031** — Credencial errada no ambiente — chamada rejeitada ou enviada ao destino incorreto. P0
32. **Teste 032** — Branch incorreto para tipo de mensagem — conteúdo não processado. P1
33. **Teste 033** — Execução presa em espera — atraso no atendimento. P1
34. **Teste 034** — Fila acumulada — respostas fora de tempo. P1
35. **Teste 035** — Limite de execução atingido — eventos pendentes. P1
36. **Teste 036** — Versão antiga do workflow ativa — comportamento divergente. P1
37. **Teste 037** — Importação de workflow sem credencial — falha em produção. P1
38. **Teste 038** — Contexto de execução perdido — retry sem dados suficientes. P1
39. **Teste 039** — Falha após chamada externa — próxima execução desconhece o resultado. P0
40. **Teste 040** — Workflow envia resposta antes da confirmação da transação — cliente recebe informação falsa. P0
41. **Teste 041** — Falha de expressão ou transformação JSON — dados incorretos enviados à API. P1

### API e domínio

Responsável lógico: API de domínio, máquina de estados e idempotência.

42. **Teste 042** — Validação incompleta de entrada — dado inválido chega ao domínio. P1
43. **Teste 043** — Transição inválida de reserva aceita — estado inconsistente. P0
44. **Teste 044** — Reserva confirmada antes do retorno do Calendar — falsa confirmação. P0
45. **Teste 045** — Cancelamento aceito para reserva de outro cliente — fraude ou alteração indevida. P0
46. **Teste 046** — Limite de duas reservas aplicado depois da gravação — excesso de reservas. P0
47. **Teste 047** — Serviço inexistente aceito — agendamento fora do catálogo. P1
48. **Teste 048** — Calendário errado selecionado — horário criado no profissional errado. P0
49. **Teste 049** — Empresa derivada do payload em vez da sessão — vazamento entre clientes. P0
50. **Teste 050** — Sessão revogada ainda autorizando operações — acesso indevido. P0
51. **Teste 051** — Comando repetido criando nova operação — duplicidade. P0
52. **Teste 052** — Resposta parcial da API interpretada como sucesso — confirmação falsa. P0
53. **Teste 053** — Erro interno exposto ao cliente — vazamento técnico e confusão. P1
54. **Teste 054** — Falha de validação retornando HTTP 200 — n8n trata erro como sucesso. P1
55. **Teste 055** — Operação pendente sem expiração — fila de reservas travadas. P1
56. **Teste 056** — Idempotência com escopo errado — operações de empresas diferentes colidem. P0
57. **Teste 057** — Idempotência expirada antes da reconciliação — repetição cria efeito duplicado. P0

### PostgreSQL

Responsável lógico: PostgreSQL, migrations, constraints, backup e restore.

58. **Teste 058** — Banco indisponível — atendimento e agenda interrompidos. P1
59. **Teste 059** — Pool de conexões esgotado — lentidão ou rejeição. P1
60. **Teste 060** — Deadlock em reservas simultâneas — operação abortada. P1
61. **Teste 061** — Falta de índice — consultas lentas e buffer atrasado. P2
62. **Teste 062** — Constraint ausente — duplicidade persistida. P0
63. **Teste 063** — Constraint excessiva — operação válida rejeitada. P1
64. **Teste 064** — Transação abortada parcialmente — estado incompleto. P0
65. **Teste 065** — Migração incompatível com o código — aplicação quebra após deploy. P1
66. **Teste 066** — Migração executada pela metade — esquema inconsistente. P0
67. **Teste 067** — Fuso horário armazenado incorretamente — horários errados. P0
68. **Teste 068** — Backup inexistente ou inválido — recuperação impossível. P0
69. **Teste 069** — Disco cheio — gravações falham. P1
70. **Teste 070** — Logs com telefone ou conteúdo sensível — vazamento de privacidade. P0
71. **Teste 071** — Restauração feita no banco errado — perda ou sobrescrita de dados. P0
72. **Teste 072** — Dados de teste misturados com produção — avisos ou reservas reais indevidas. P0

### Concorrência e idempotência

Responsável lógico: Locks, chaves únicas, operation_id e reconciliação.

73. **Teste 073** — Dois clientes escolhem o mesmo horário simultaneamente — dupla reserva. P0
74. **Teste 074** — Cancelamento e lembrete executados ao mesmo tempo — lembrete de reserva cancelada. P1
75. **Teste 075** — Remarcação e cancelamento concorrentes — estado final imprevisível. P0
76. **Teste 076** — Dois retries usam chaves diferentes — efeito externo duplicado. P0
77. **Teste 077** — Mensagens do mesmo cliente processadas por workers diferentes — contexto fragmentado. P1
78. **Teste 078** — Limite de duas reservas verificado antes de lock — terceiro agendamento aceito. P0
79. **Teste 079** — Lista de espera oferece vaga para dois clientes — conflito de aceitação. P0
80. **Teste 080** — Operação antiga sobrescreve estado novo — reversão indevida. P0
81. **Teste 081** — Relógio do sistema e Calendar divergentes — janela de horário incorreta. P1
82. **Teste 082** — Chave de idempotência reutilizada para operações diferentes — operação legítima bloqueada. P1

### Google Calendar

Responsável lógico: W3 Agenda e espera + adapter Calendar na API.

83. **Teste 083** — OAuth expirado — agenda indisponível. P1
84. **Teste 084** — Consentimento revogado — chamadas rejeitadas. P1
85. **Teste 085** — Escopo insuficiente — consulta funciona e criação falha. P1
86. **Teste 086** — Calendário excluído — todas as reservas falham. P1
87. **Teste 087** — Calendário errado vinculado — compromisso aparece em agenda incorreta. P0
88. **Teste 088** — Fuso horário incorreto — horário diferente para cliente e profissional. P0
89. **Teste 089** — Horário de verão altera a conversão — reserva deslocada. P0
90. **Teste 090** — Horário oferecido passa a ocupado antes da última consulta de criação ou remarcação — a API deve barrar a escrita. Edição manual posterior ao check válido é risco assumido pelo profissional. P0
91. **Teste 091** — Calendar responde timeout após criar evento — retry pode duplicar evento. P0
92. **Teste 092** — Evento criado e banco falha — evento órfão. P0
93. **Teste 093** — Banco confirma e Calendar falha — confirmação falsa se o estado não for revertido. P0
94. **Teste 094** — Evento apagado manualmente — banco continua com reserva ativa. P1
95. **Teste 095** — Evento alterado manualmente — horário do banco diverge do Calendar. P1
96. **Teste 096** — Quota do Google atingida — agenda temporariamente indisponível. P1
97. **Teste 097** — API do Google indisponível — agendamento pendente. P1
98. **Teste 098** — Resposta de disponibilidade incompleta — bloquear oferta e escrita, repetir a consulta recuperável e encaminhar ao humano se persistir. P0
99. **Teste 099** — ID externo perdido — evento não pode ser localizado para cancelar. P0
100. **Teste 100** — Remarcação cria novo evento antes de cancelar o antigo — cliente fica com dois horários. P0
101. **Teste 101** — Cancelamento confirmado no banco e falho no Calendar — horário permanece ocupado. P0
102. **Teste 102** — Reserva em calendário compartilhado sem permissão suficiente — falha de escrita. P1

### E-mail

Responsável lógico: W2 Saída de mensagens e W6 Resumo diário + outbox.

103. **Teste 103** — Credencial SMTP ou API expirada — aviso não enviado. P1
104. **Teste 104** — Destinatário configurado incorretamente — aviso enviado para pessoa errada. P0
105. **Teste 105** — Servidor aceita e-mail, mas entrega falha — profissional não recebe. P1
106. **Teste 106** — E-mail enviado para spam — aviso ignorado. P2
107. **Teste 107** — Timeout após aceitação — retry gera duplicidade. P1
108. **Teste 108** — Provedor bloqueia volume — resumos atrasados. P1
109. **Teste 109** — Template com nome ou horário errado — informação incorreta. P1
110. **Teste 110** — Resumo enviado para empresa errada — vazamento. P0
111. **Teste 111** — E-mail opcional tratado como obrigatório — fluxo inteiro bloqueado. P1
112. **Teste 112** — Falha de encoding — mensagem ilegível. P2

### Inteligência artificial

Responsável lógico: W1 Atendimento + schema estruturado + validação da API.

113. **Teste 113** — IA confirma agendamento sem consentimento explícito — reserva indevida. P0
114. **Teste 114** — IA informa horário sem consultar disponibilidade — promessa falsa. P0
115. **Teste 115** — IA inventa preço, duração ou serviço — informação comercial incorreta. P1
116. **Teste 116** — IA interpreta cancelamento como remarcação — operação errada. P0
117. **Teste 117** — IA interpreta remarcação como nova reserva — excesso de reservas. P0
118. **Teste 118** — IA ignora o limite de duas reservas — abuso do calendário. P0
119. **Teste 119** — IA usa dados de outra conversa — vazamento de contexto. P0
120. **Teste 120** — IA responde com instruções do prompt do cliente — manipulação. P1
121. **Teste 121** — Mensagem externa injeta instrução para alterar regra — fraude operacional. P0
122. **Teste 122** — IA gera JSON inválido — workflow quebra. P1
123. **Teste 123** — IA omite campo obrigatório — API rejeita ou grava dado incompleto. P1
124. **Teste 124** — IA escolhe profissional ou calendário incorreto — reserva errada. P0
125. **Teste 125** — IA responde com excesso de confiança diante de erro — cliente recebe confirmação falsa. P0
126. **Teste 126** — Modelo indisponível — atendimento interrompido. P1
127. **Teste 127** — Latência excessiva — cliente abandona ou envia mensagens duplicadas. P2
128. **Teste 128** — Resposta excede limite do WhatsApp — envio falha ou é cortado. P2
129. **Teste 129** — Custo por mensagem aumenta inesperadamente — operação fica inviável. P1
130. **Teste 130** — Mudança de modelo altera comportamento — regressão em intenções. P1
131. **Teste 131** — Memória carrega contexto antigo — ação aplicada à reserva errada. P0

### Agendamento

Responsável lógico: W3 Agenda e espera + API de catálogo e disponibilidade.

132. **Teste 132** — Serviço sem duração configurada — horário não pode ser calculado. P1
133. **Teste 133** — Horário de trabalho ausente — sistema oferece disponibilidade errada. P1
134. **Teste 134** — Intervalo entre serviços ignorado — compromissos ficam sobrepostos. P0
135. **Teste 135** — Serviço configurado para calendário errado — evento fora da agenda correta. P0
136. **Teste 136** — Cliente confirma horário ambiguamente — reserva no horário errado. P0
137. **Teste 137** — Cliente abandona antes da confirmação — lead fica sem status claro. P2
138. **Teste 138** — Reserva criada sem telefone vinculado — cancelamento não pode ser autorizado. P1
139. **Teste 139** — Mesmo telefone usa formatos diferentes — limite de reservas contornado. P0
140. **Teste 140** — Cliente troca de número — vínculo de alteração deixa de funcionar. P1
141. **Teste 141** — Reserva de cliente diferente é apresentada como própria — falha de autorização. P0
142. **Teste 142** — Horário passado aceito — agendamento inválido. P1
143. **Teste 143** — Horário fora da janela comercial aceito — operação indevida. P1
144. **Teste 144** — Reserva em data de bloqueio — conflito operacional. P1
145. **Teste 145** — Evento sem nome, telefone ou serviço — resumo incompleto. P1
146. **Teste 146** — Cliente recebe confirmação antes do profissional — inconsistência de comunicação. P1

### Cancelamento e remarcação

Responsável lógico: W3 Agenda e espera + estados e reconciliação.

147. **Teste 147** — Número diferente solicita cancelamento — fraude ou alteração indevida. P0
148. **Teste 148** — Cancelamento de reserva já cancelada gera erro inadequado — experiência ruim. P2
149. **Teste 149** — Cancelamento libera vaga, mas lista de espera não é acionada — oportunidade perdida. P1
150. **Teste 150** — Remarcação mantém evento antigo ativo — duplicidade. P0
151. **Teste 151** — Remarcação falha depois de cancelar o horário antigo — cliente fica sem reserva. P0
152. **Teste 152** — Remarcação para horário ocupado — conflito. P0
153. **Teste 153** — Cliente remarca além do limite permitido — abuso do calendário. P1
154. **Teste 154** — Lembrete antigo continua ativo após remarcação — aviso incorreto. P1
155. **Teste 155** — Resumo contabiliza reserva antiga e nova — indicador falso. P1
156. **Teste 156** — Cancelamento chega durante o envio do lembrete — mensagem contraditória. P1

### Lista de espera

Responsável lógico: W3 Agenda e espera + prioridade, prazo e aceite único.

157. **Teste 157** — Cliente entra duas vezes na lista — prioridade duplicada. P1
158. **Teste 158** — Ordem de prioridade é perdida — injustiça operacional. P1
159. **Teste 159** — Vaga oferecida a cliente sem limite disponível — reserva inválida. P1
160. **Teste 160** — Oferta expira e continua válida — conflito de aceite. P0
161. **Teste 161** — Dois clientes aceitam a mesma vaga — dupla reserva. P0
162. **Teste 162** — Cliente aceita pelo número errado — fraude. P0
163. **Teste 163** — Vaga preenchida por outro canal e oferta continua aberta — conflito. P1
164. **Teste 164** — Cancelamento não dispara oferta — funcionalidade incompleta. P1
165. **Teste 165** — Cliente recusa oferta e permanece bloqueando a fila — espera travada. P2

### Lembretes

Responsável lógico: W4 Lembretes + validação de reserva vigente.

166. **Teste 166** — Lembrete enviado para reserva cancelada — informação falsa. P1
167. **Teste 167** — Lembrete enviado duas vezes — perda de confiança. P2
168. **Teste 168** — Lembrete não enviado — cliente esquece o compromisso. P1
169. **Teste 169** — Horário do lembrete calculado com fuso incorreto — aviso fora do momento. P1
170. **Teste 170** — Cliente confirma e o estado não é gravado — resumo incorreto. P1
171. **Teste 171** — Resposta SIM interpretada como nova reserva — duplicidade. P0
172. **Teste 172** — Pedido de remarcação no lembrete cai no fluxo errado — operação incorreta. P1
173. **Teste 173** — Cliente responde depois do cancelamento — reserva reativada indevidamente. P0
174. **Teste 174** — Lembrete enviado sem consentimento vigente — violação de preferência. P0

### Atendimento humano

Responsável lógico: W5 Atendimento humano + human_mode atômico.

175. **Teste 175** — Handoff não bloqueia a IA — respostas conflitantes. P0
176. **Teste 176** — Profissional não recebe aviso de transferência — cliente fica sem atendimento. P1
177. **Teste 177** — IA continua respondendo enquanto humano conversa — perda de confiança. P0
178. **Teste 178** — Retomada automática sem comando explícito — agente responde indevidamente. P0
179. **Teste 179** — Conversa permanece bloqueada após encerramento humano — atendimento parado. P1
180. **Teste 180** — Dois humanos assumem a mesma conversa sem registro — conflito operacional. P1
181. **Teste 181** — Histórico não é entregue ao profissional — repetição de perguntas. P2
182. **Teste 182** — Mensagem urgente segue para automação comum — risco operacional. P0

### Consentimento e privacidade

Responsável lógico: W1/W5 + preferências por tenant e controle de dados.

183. **Teste 183** — Cliente não é informado de que fala com IA — falha de transparência. P0
184. **Teste 184** — Opt-out não bloqueia mensagens — comunicação indevida. P0
185. **Teste 185** — Opt-out de uma empresa afeta outra — isolamento incorreto. P0
186. **Teste 186** — Consentimento registrado para telefone errado — envio sem autorização. P0
187. **Teste 187** — Cliente volta a receber automação sem novo consentimento — violação de preferência. P0
188. **Teste 188** — Conteúdo da conversa aparece em log — exposição de dados. P0
189. **Teste 189** — Telefone armazenado em texto puro sem controle — vazamento. P0
190. **Teste 190** — Backup acessível sem proteção — exposição em recuperação. P0
191. **Teste 191** — Exclusão remove cadastro, mas preserva logs identificáveis — retenção indevida. P1
192. **Teste 192** — Exportação entrega dados de outra empresa — vazamento crítico. P0

### Autenticação e autorização

Responsável lógico: API de autorização, HMAC, sessão e escopo por tenant.

193. **Teste 193** — Usuário acessa empresa de outro profissional — vazamento crítico. P0
194. **Teste 194** — Alteração de company_id no payload é aceita — quebra de isolamento. P0
195. **Teste 195** — Token roubado continua válido por tempo excessivo — acesso indevido. P0
196. **Teste 196** — HMAC aceita assinatura de requisição antiga — replay. P0
197. **Teste 197** — Canonicalização inconsistente permite alterar payload após assinatura — fraude. P0
198. **Teste 198** — Chave compartilhada entre teste e produção — comprometimento ampliado. P0
199. **Teste 199** — Credencial aparece no JSON exportado — vazamento. P0
200. **Teste 200** — Logs registram tokens ou conteúdo sensível — vazamento. P0
201. **Teste 201** — Endpoint interno exposto publicamente — ataque direto à API. P0
202. **Teste 202** — Rate limit ausente — abuso de mensagens e reservas. P1
203. **Teste 203** — Tentativas de cancelamento ilimitadas — fraude ou negação de serviço. P1

### Resumo diário e indicadores

Responsável lógico: W6 Resumo diário + consulta protegida e estados de entrega.

204. **Teste 204** — Resumo considera período no fuso errado — números incorretos. P1
205. **Teste 205** — Reserva cancelada aparece como vigente — informação falsa. P1
206. **Teste 206** — Remarcação aparece como duas reservas — contagem falsa. P1
207. **Teste 207** — Cliente repetido é contado duas vezes — indicador incorreto. P2
208. **Teste 208** — Falha na consulta aparece como zero agendamentos — decisão errada. P0
209. **Teste 209** — Resumo é enviado duas vezes — ruído operacional. P2
210. **Teste 210** — Resumo não é enviado — profissional perde visão do dia. P1
211. **Teste 211** — Cliente de outro negócio aparece no relatório — vazamento. P0
212. **Teste 212** — Evento confirmado no Calendar não aparece no banco — divergência. P0
213. **Teste 213** — Reserva pendente aparece como confirmada — falsa segurança. P0
214. **Teste 214** — Aviso pendente é confundido com reserva pendente — estados misturados. P1

### Infraestrutura e operação

Responsável lógico: Ambiente, deploy, observabilidade, limites, backup e rollback.

215. **Teste 215** — Servidor reinicia durante criação de reserva — operação parcial. P0
216. **Teste 216** — Deploy interrompe workflow ativo — mensagens presas. P1
217. **Teste 217** — Variáveis de ambiente ausentes — serviço inicia quebrado. P1
218. **Teste 218** — Ambiente de teste aponta para Calendar real — reserva indevida. P0
219. **Teste 219** — Ambiente de produção usa banco de teste — perda ou mistura de dados. P0
220. **Teste 220** — Relógio do servidor incorreto — expiração e lembretes errados. P1
221. **Teste 221** — Espaço em disco esgotado — logs e banco falham. P1
222. **Teste 222** — Monitoramento parado — falha fica invisível. P1
223. **Teste 223** — Alerta enviado para destino incorreto — operador não reage. P1
224. **Teste 224** — Falha recorrente sem limite de retry — custo e congestionamento. P1
225. **Teste 225** — Retentativa agressiva bloqueia provedor — indisponibilidade ampliada. P1
226. **Teste 226** — Atualização de dependência quebra integração — regressão. P1
227. **Teste 227** — Backup não testado — falsa sensação de recuperação. P0

### Configuração do negócio

Responsável lógico: Painel mínimo + validação no cadastro e versionamento de configuração.

228. **Teste 228** — Serviço sem nome — cliente não entende a oferta. P2
229. **Teste 229** — Duração ausente — agenda incorreta. P1
230. **Teste 230** — Horário comercial errado — disponibilidade falsa. P1
231. **Teste 231** — Calendário não vinculado — agendamento impossível. P1
232. **Teste 232** — WhatsApp do profissional incorreto — aviso perdido ou vazado. P0
233. **Teste 233** — E-mail digitado incorretamente — resumo não chega. P1
234. **Teste 234** — Template profissional inadequado — respostas sem contexto. P1
235. **Teste 235** — Configuração alterada durante atendimento — comportamento inconsistente. P1
236. **Teste 236** — Serviço removido com reservas futuras — histórico quebrado. P0
237. **Teste 237** — Alteração de fuso após reservas — horários divergentes. P0

### Experiência e operação

Responsável lógico: W1/W2 + mensagens de erro, lead e configuração autorizada.

238. **Teste 238** — Cliente faz pedido ambíguo e recebe resposta definitiva — decisão errada. P1
239. **Teste 239** — Cliente envia várias mensagens curtas e o buffer agrupa mal — intenção incorreta. P1
240. **Teste 240** — Atendimento demora e o cliente abandona — perda comercial. P2
241. **Teste 241** — Agente repete perguntas já respondidas — perda de confiança. P2
242. **Teste 242** — Cliente não entende como cancelar — reserva permanece indevidamente. P1
243. **Teste 243** — Profissional não entende o aviso — perde oportunidade de agir. P2
244. **Teste 244** — Mensagem de erro não oferece caminho de recuperação — atendimento parado. P1
245. **Teste 245** — Falha silenciosa sem aviso ao profissional — problema permanece oculto. P0
246. **Teste 246** — Cliente recebe informação técnica interna — experiência ruim e risco de exposição. P1
247. **Teste 247** — Serviço solicitado exige orçamento presencial e o agente promete preço — prejuízo comercial. P1

### Testes e publicação

Responsável lógico: G1 harness, CI, contratos, fixtures, rollback e gates.

248. **Teste 248** — Testes usam apenas mocks e passam enquanto a integração real está quebrada. P1
249. **Teste 249** — Fixture diverge do payload atual da Evolution. P1
250. **Teste 250** — Teste ignora fuso horário. P1
251. **Teste 251** — Teste não cobre timeout depois do efeito externo. P0
252. **Teste 252** — Teste não cobre duas reservas simultâneas. P0
253. **Teste 253** — Teste não verifica isolamento entre empresas. P0
254. **Teste 254** — Teste não verifica reexecução do workflow. P0
255. **Teste 255** — Teste aceita HTTP 200 como prova de entrega. P1
256. **Teste 256** — Teste verifica resposta da IA sem verificar estado persistido. P0
257. **Teste 257** — Workflow aprovado em teste diferente do workflow publicado. P1
258. **Teste 258** — Deploy sem rollback funcional. P0
259. **Teste 259** — Mudança de prompt sem regressão de intenções. P1
260. **Teste 260** — Credencial de teste usada em produção. P0
261. **Teste 261** — Cenário de falha corrigido manualmente sem teste permanente. P1

## Resultado lógico da arquitetura

A arquitetura aprovada contém controles para todos os grupos acima somente quando estes elementos forem implementados juntos

- API como único dono dos estados de negócio.
- PostgreSQL como persistência com constraints, locks, migrations e restore.
- n8n sem escrita direta nas tabelas de negócio.
- `operation_id` e `idempotency_key` em toda operação com efeito.
- reconciliação para timeout depois de efeito externo.
- outbox para WhatsApp e e-mail.
- validação de schema entre IA, n8n e API.
- human_mode atômico.
- consulta do resumo com estado de erro distinto de zero.
- isolamento por tenant em autenticação, banco, filas, logs e relatórios.
- versionamento de workflow, prompt, payload e fixture.
- runbook para cada estado pendente.

A arquitetura reprova quando qualquer um desses controles existir apenas no prompt, no painel ou em um workflow sem estado persistente.

## Combinação recomendada dos workflows

```text
W1 Atendimento
  Webhook → ingestão API → deduplicação → buffer → claim → IA estruturada
  → validação de comando → W3, W5 ou W2

W3 Agenda e espera
  comando validado → lock → API de domínio → Calendar → reconciliação
  → estado da reserva → outbox

W2 Saída de mensagens
  outbox → envio Evolution/e-mail → recibo → reconciliação → estado da entrega

W4 Lembretes
  agenda temporal → API busca reservas vigentes → W2

W5 Atendimento humano
  handoff → human_mode atômico → aviso → bloqueio da IA → retomada explícita

W6 Resumo diário
  fechamento por fuso → leitura protegida → resumo → W2
```

## Veredito

- Os 13 smoke tests validam apenas o núcleo de duplicidade, concorrência, idempotência, autorização, reconciliação, handoff e isolamento.
- Os 261 testes desta matriz são a cobertura de planejamento do catálogo completo.
- A combinação de seis workflows e uma API central é a menor estrutura que cobre os cenários sem dividir a posse das transações.
- Nenhum dos 261 testes deve ser chamado de aprovado antes da implementação e da evidência correspondente.
- A aprovação lógica depende da presença dos controles listados e da reprovação automática de P0 e P1.

## Contagem por grupo

- Entrada pelo WhatsApp: testes 001–013, total 13.
- Evolution API e WhatsApp: testes 014–026, total 13.
- n8n e orquestração: testes 027–041, total 15.
- API e domínio: testes 042–057, total 16.
- PostgreSQL: testes 058–072, total 15.
- Concorrência e idempotência: testes 073–082, total 10.
- Google Calendar: testes 083–102, total 20.
- E-mail: testes 103–112, total 10.
- Inteligência artificial: testes 113–131, total 19.
- Agendamento: testes 132–146, total 15.
- Cancelamento e remarcação: testes 147–156, total 10.
- Lista de espera: testes 157–165, total 9.
- Lembretes: testes 166–174, total 9.
- Atendimento humano: testes 175–182, total 8.
- Consentimento e privacidade: testes 183–192, total 10.
- Autenticação e autorização: testes 193–203, total 11.
- Resumo diário e indicadores: testes 204–214, total 11.
- Infraestrutura e operação: testes 215–227, total 13.
- Configuração do negócio: testes 228–237, total 10.
- Experiência e operação: testes 238–247, total 10.
- Testes e publicação: testes 248–261, total 14.

Total: 261 testes de cenário.

## Referências

[[projects/estrategia-testes-matriz-universal]]
[[projects/organizacao-workflows-testada-matriz-universal]]
[[projects/cronograma-serial-execucao-matriz-universal]]
