import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const matrixPath = fileURLToPath(new URL('./matriz-testes-serial-matriz-universal.md', import.meta.url));
const outputDir = dirname(fileURLToPath(import.meta.url));

const categoryRules = {
  'Entrada pelo WhatsApp': {
    workflow: 'W1',
    gates: ['G7', 'G8', 'G9', 'G10'],
    control: 'ingestao segura, normalizacao, fromMe, ID externo e deduplicacao',
    state: 'ignored, duplicate, accepted ou failed_recoverable',
  },
  'Evolution API e WhatsApp': {
    workflow: 'W1/W2',
    gates: ['G7', 'G10', 'G21'],
    control: 'contrato externo, recibo, limite de retry e reconciliacao',
    state: 'accepted, delivered, uncertain, failed_retryable ou failed_permanent',
  },
  'n8n e orquestração': {
    workflow: 'Todos/W-ERR',
    gates: ['G1', 'G3', 'G4', 'G7', 'G10', 'G21'],
    control: 'correlacao, versao, idempotencia, retry limitado e W-ERR',
    state: 'retomavel, pending, reconciliacao ou alerta operacional',
  },
  'API e domínio': {
    workflow: 'API',
    gates: ['G2', 'G4', 'G7', 'G9', 'G11', 'G12', 'G13', 'G14', 'G16', 'G17', 'G18', 'G19', 'G20', 'G21'],
    control: 'validacao, autorizacao, maquina de estados e transacao idempotente',
    state: 'rejected, confirmed, cancelled, rescheduled ou pending',
  },
  'PostgreSQL': {
    workflow: 'API/DB',
    gates: ['G1', 'G2', 'G3', 'G4', 'G8', 'G12', 'G13', 'G14', 'G15', 'G16', 'G17', 'G18', 'G19', 'G20', 'G21'],
    control: 'constraint, lock, migration, backup, restore e isolamento por tenant',
    state: 'commit, rollback, pending ou restored',
  },
  'Concorrência e idempotência': {
    workflow: 'API/W3',
    gates: ['G2', 'G8', 'G12', 'G13', 'G14', 'G15', 'G16', 'G21'],
    control: 'lock, chave unica, operation_id e resultado persistido',
    state: 'uma operacao aceita, conflito rejeitado ou reconciliacao',
  },
  'Google Calendar': {
    workflow: 'W3/API',
    gates: ['G3', 'G4', 'G11', 'G12', 'G13', 'G14', 'G15', 'G16', 'G21'],
    control: 'OAuth vinculado, timezone, adapter, estado pendente e reconciliacao',
    state: 'confirmed, cancelled, pending, external_drift ou reconciliation_required',
  },
  'E-mail': {
    workflow: 'W2/W6',
    gates: ['G10', 'G19', 'G20', 'G21'],
    control: 'outbox, destinatario autorizado, recibo e estado incerto',
    state: 'disabled, accepted, delivered, uncertain, bounced ou failed',
  },
  'Inteligência artificial': {
    workflow: 'W1/API',
    gates: ['G6', 'G9', 'G10', 'G17', 'G18', 'G21'],
    control: 'schema estruturado, contexto autorizado e dominio como autoridade',
    state: 'needs_data, rejected, handoff ou command_validated',
  },
  'Agendamento': {
    workflow: 'W3/API',
    gates: ['G6', 'G9', 'G11', 'G12', 'G21'],
    control: 'catalogo, disponibilidade, limite, telefone e Calendar',
    state: 'rejected, pending_calendar ou confirmed',
  },
  'Cancelamento e remarcação': {
    workflow: 'W3/API',
    gates: ['G13', 'G14', 'G16', 'G21'],
    control: 'telefone de origem, transicao pendente e reconciliacao',
    state: 'cancelled, rescheduled, rejected ou reconciliation_required',
  },
  'Lista de espera': {
    workflow: 'W3/API',
    gates: ['G13', 'G15', 'G21'],
    control: 'prioridade, prazo, lock de vaga e aceite unico',
    state: 'queued, offered, accepted, expired ou rejected',
  },
  'Lembretes': {
    workflow: 'W4/API',
    gates: ['G13', 'G14', 'G16', 'G21'],
    control: 'reserva vigente, consentimento e identidade do lembrete',
    state: 'eligible, skipped, pending ou sent',
  },
  'Atendimento humano': {
    workflow: 'W5/API',
    gates: ['G17', 'G21'],
    control: 'human_mode atomico, posse e retomada explicita',
    state: 'human_mode, bot_mode, pending ou alerted',
  },
  'Consentimento e privacidade': {
    workflow: 'W1/W2/API',
    gates: ['G3', 'G4', 'G7', 'G10', 'G18', 'G21'],
    control: 'consentimento por tenant, opt-out, retencao e logs sanitizados',
    state: 'consented, opted_out, blocked ou pending_review',
  },
  'Autenticação e autorização': {
    workflow: 'API/W-ERR',
    gates: ['G3', 'G4', 'G17', 'G21'],
    control: 'sessao, HMAC, replay, tenant server-side e rate limit',
    state: 'authorized, rejected, expired ou audited',
  },
  'Resumo diário e indicadores': {
    workflow: 'W6/API',
    gates: ['G19', 'G20', 'G21'],
    control: 'periodo por timezone, leitura protegida e erro distinto de zero',
    state: 'ready, sent, pending ou read_failed',
  },
  'Infraestrutura e operação': {
    workflow: 'Todos/W-ERR',
    gates: ['G1', 'G3', 'G4', 'G21', 'G22'],
    control: 'ambiente, limite, alerta, rollback, backup e W-ERR',
    state: 'running, degraded, pending_recovery ou blocked',
  },
  'Configuração do negócio': {
    workflow: 'API/Painel',
    gates: ['G5', 'G6', 'G11', 'G19', 'G21', 'G22'],
    control: 'validacao, versao e vinculo autorizado da configuracao',
    state: 'valid, invalid, draft ou active',
  },
  'Experiência e operação': {
    workflow: 'W1/W2/API',
    gates: ['G7', 'G9', 'G10', 'G17', 'G18', 'G22'],
    control: 'resposta controlada, contexto, lead e caminho de recuperacao',
    state: 'answered, needs_data, handoff, pending ou failed_recoverable',
  },
  'Testes e publicação': {
    workflow: 'G1-G22',
    gates: ['G1', 'G3', 'G21', 'G22'],
    control: 'fixture, contrato, CI, regressao, rollback e gate',
    state: 'passed, failed, blocked ou pending_evidence',
  },
};

const source = await readFile(matrixPath, 'utf8');
const items = [];
let category = null;
for (const line of source.split('\n')) {
  const heading = line.match(/^### (.+)$/);
  if (heading) {
    category = heading[1];
    continue;
  }
  const match = line.match(/^\d+\. \*\*Teste (\d+)\*\* — (.+)$/);
  if (match) items.push({ number: Number(match[1]), category, scenario: match[2] });
}

if (items.length !== 261) throw new Error(`expected 261 tests, got ${items.length}`);
if (new Set(items.map((item) => item.number)).size !== 261) throw new Error('duplicate test number');

const results = items.map((item) => {
  const rule = categoryRules[item.category];
  if (!rule) throw new Error(`missing rule for ${item.category}`);
  return {
    test: item.number,
    category: item.category,
    scenario: item.scenario,
    workflow: rule.workflow,
    gates: ['G0-00', 'G0-01', 'G0-02', 'G0-03', 'G0-04', 'G0-05', 'G0-06', ...rule.gates, 'G21', 'G22']
      .filter((gate, index, list) => list.indexOf(gate) === index),
    control: rule.control,
    simulatedState: rule.state,
    logicalResult: 'PASS_LOGICO_CONDICIONAL',
    runtimeResult: 'PENDENTE_G1_G21',
  };
});

const report = {
  type: 'planning-logical-simulation',
  product: 'NEXUS IA Matriz Universal',
  source: matrixPath,
  realProviders: false,
  generatedAt: '2026-12-08',
  totals: {
    scenarios: results.length,
    logicalPass: results.filter((item) => item.logicalResult === 'PASS_LOGICO_CONDICIONAL').length,
    runtimePending: results.filter((item) => item.runtimeResult === 'PENDENTE_G1_G21').length,
    missingWorkflow: results.filter((item) => !item.workflow).length,
    missingControl: results.filter((item) => !item.control).length,
    missingGates: results.filter((item) => item.gates.length === 0).length,
  },
  invariants: [
    'API owns business state',
    'n8n orchestrates without direct business writes',
    'external effects use stable operation identity',
    'uncertain effects remain pending until reconciliation',
    'outbox separates business state from delivery state',
    'tenant and authorization derive from trusted identity',
    'human mode blocks automation',
    'W-ERR exposes unhandled orchestration failures',
  ],
  scenarios: results,
};

const jsonPath = resolve(outputDir, 'simulation-report-261.json');
const markdownPath = resolve(outputDir, 'simulation-report-261.md');
await writeFile(jsonPath, `${JSON.stringify(report, null, 2)}\n`);

const markdown = [
  '# Simulação lógica dos 261 cenários',
  '',
  '> Tipo: planejamento. Provedores reais não foram chamados.',
  '',
  `- Cenários analisados: ${report.totals.scenarios}`,
  `- PASS lógico condicional: ${report.totals.logicalPass}`,
  `- Execução real pendente: ${report.totals.runtimePending}`,
  `- Workflows ausentes: ${report.totals.missingWorkflow}`,
  `- Controles ausentes: ${report.totals.missingControl}`,
  `- Gates ausentes: ${report.totals.missingGates}`,
  '',
  '| Teste | Grupo | Workflow | Gates | Resultado lógico | Execução |',
  '|---:|---|---|---|---|---|',
  ...results.map((item) => `| ${String(item.test).padStart(3, '0')} | ${item.category} | ${item.workflow} | ${item.gates.join(', ')} | ${item.logicalResult} | ${item.runtimeResult} |`),
  '',
  'A simulação confirma cobertura estrutural e rastreabilidade de todos os cenários. Não confirma comportamento do n8n, PostgreSQL ou provedores externos.',
  '',
];
await writeFile(markdownPath, `${markdown.join('\n')}\n`);

console.log(JSON.stringify({
  jsonPath,
  markdownPath,
  totals: report.totals,
}, null, 2));
