/**
 * NODE: Escalação / Handoff Humano
 * CAMADA: Atendimento
 * O QUE FAZ: Detecta quando paciente precisa de humano e gera registro
 * ENTRADA: texto do paciente + config do tenant
 * SAÍDA: { shouldEscalate, reason, message, record }
 *
 * GATILHOS:
 *   - Pedido explícito de humano ("quero falar com alguém", "atendente")
 *   - Reclamação grave (insatisfação repetida, ameaça de processo)
 *   - Emergência médica (detectada pelo content-filter como dangerous)
 *   - Falha repetida do bot (3+ tentativas sem resolução)
 *
 * EDGE CASES:
 *   - Input null → não escala
 *   - Sem regra de escalonamento no tenant → usa mensagem padrão
 */

const ESCALATION_PATTERNS = [
  /\b(falar\s+com\s+(um\s+)?(alguém|humano|atendente|pessoa|recepção|recepcionista))\b/i,
  /\b(quero\s+(um\s+)?(humano|atendente|pessoa))\b/i,
  /\b(me\s+transfir[ae]|transfere|passa\s+pra)\b/i,
  /\b(advogado|processo|procon|reclame\s+aqui|ouvidoria)\b/i,
  /\b(não\s+resolve|não\s+funciona|péssimo|horrível)\b.*\b(atendimento|serviço|bot)\b/i,
  /\b(já\s+tentei|terceira\s+vez|de\s+novo\s+não)\b/i,
  /\b(revisar\s+decis[aã]o|n[aã]o\s+concordo\s+com\s+a\s+decis[aã]o|falar\s+com\s+humano\s+sobre\s+decis[aã]o)\b/i,
];

const DEFAULT_HANDOFF_MESSAGE =
  'Vou te conectar com nossa equipe. Aguarde um momento ou ligue para nosso telefone de contato.';

/**
 * Detecta se o texto indica necessidade de escalonamento.
 */
function detectEscalation(text) {
  if (!text || typeof text !== 'string') {
    return { shouldEscalate: false, reason: null, patterns: [] };
  }

  const matched = [];
  for (const pattern of ESCALATION_PATTERNS) {
    if (pattern.test(text)) {
      matched.push(pattern.source.slice(0, 50));
    }
  }

  if (matched.length === 0) {
    return { shouldEscalate: false, reason: null, patterns: [] };
  }

  let reason = 'explicit_request';
  if (/advogado|processo|procon|reclame|ouvidoria/i.test(text)) {
    reason = 'legal_threat';
  } else if (/já\s+tentei|terceira|de\s+novo/i.test(text)) {
    reason = 'repeated_failure';
  } else if (/péssimo|horrível|não\s+resolve/i.test(text)) {
    reason = 'severe_complaint';
  }

  return { shouldEscalate: true, reason, patterns: matched };
}

/**
 * Gera mensagem de handoff usando config do tenant.
 */
function buildHandoffMessage(tenantConfig) {
  if (tenantConfig && tenantConfig.regra_escalonamento) {
    return tenantConfig.regra_escalonamento.trim();
  }
  return DEFAULT_HANDOFF_MESSAGE;
}

/**
 * Monta registro de escalonamento para persistir.
 */
function buildEscalationRecord(sourceId, tenantId, reason, channel) {
  return {
    tenant_id: tenantId,
    source_id: sourceId,
    reason,
    channel: channel || 'unknown',
    escalated_at: new Date().toISOString(),
    resolved: false,
  };
}

module.exports = {
  detectEscalation,
  buildHandoffMessage,
  buildEscalationRecord,
  ESCALATION_PATTERNS,
  DEFAULT_HANDOFF_MESSAGE,
};
