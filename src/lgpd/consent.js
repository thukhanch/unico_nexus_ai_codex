/**
 * NODE: Consentimento LGPD
 * CAMADA: LGPD
 * O QUE FAZ: Gerencia mensagens e registros de consentimento
 * ENTRADA: sourceId, tenantId, resposta do paciente
 * SAÍDA: mensagem de consentimento | registro para persistir
 *
 * EDGE CASES:
 *   - Resposta ambígua → não aceita (seguro)
 *   - Resposta com variações ("sim", "aceito", "ok") → aceita
 *   - Resposta negativa ("não", "recuso") → recusa
 */

const CONSENT_VERSION = '2.0';

const CONSENT_TEXT = [
  'Para continuar o atendimento, preciso do seu consentimento para tratar seus dados pessoais.',
  '',
  '*Dados coletados:* nome, telefone, histórico de conversa e dados de agendamento.',
  '',
  '*Finalidades:*',
  '• Agendamento e gerenciamento de consultas',
  '• Histórico de atendimento para continuidade do cuidado',
  '• Comunicação sobre suas consultas',
  '',
  '*Como seus dados são processados:*',
  '• Suas mensagens são analisadas por inteligência artificial (IA) para entender sua solicitação e agendar consultas',
  '• Seus dados são armazenados em servidores seguros (podem estar localizados fora do Brasil, com proteção equivalente)',
  '• Dados de agendamento são compartilhados com Google Calendar para gestão da agenda',
  '',
  '*Seus direitos (LGPD Art. 18):*',
  '• Solicitar acesso, correção ou exclusão dos seus dados',
  '• Revogar este consentimento a qualquer momento',
  '• Solicitar revisão humana de qualquer decisão automatizada',
  '• Solicitar portabilidade dos seus dados',
  '',
  'Você pode exercer seus direitos respondendo "meus dados" a qualquer momento.',
  '',
  'Você concorda com o tratamento dos seus dados conforme descrito acima? (sim/não)',
].join('\n');

const POSITIVE_RESPONSES = ['sim', 'aceito', 'concordo', 'ok', 'pode', 'claro', 'tudo bem', 'tá', 'ta', 'yes', 's'];
const NEGATIVE_RESPONSES = ['não', 'nao', 'recuso', 'nego', 'no', 'n', 'nunca'];

/**
 * Retorna mensagem padrão de consentimento.
 * @returns {string}
 */
function buildConsentMessage() {
  return CONSENT_TEXT;
}

/**
 * Interpreta resposta do paciente sobre consentimento.
 * @param {string} text
 * @returns {{ accepted: boolean | null, confidence: 'high' | 'low' }}
 */
function parseConsentResponse(text) {
  if (!text || typeof text !== 'string') {
    return { accepted: null, confidence: 'low' };
  }

  const normalized = text
    .trim()
    .toLowerCase()
    .replace(/[.!?,]/g, '');

  if (POSITIVE_RESPONSES.includes(normalized)) {
    return { accepted: true, confidence: 'high' };
  }

  if (NEGATIVE_RESPONSES.includes(normalized)) {
    return { accepted: false, confidence: 'high' };
  }

  // Busca parcial com word boundary
  for (const pos of POSITIVE_RESPONSES) {
    const re = new RegExp(`\\b${pos}\\b`);
    if (re.test(normalized) && normalized.length < 30) {
      return { accepted: true, confidence: 'low' };
    }
  }

  for (const neg of NEGATIVE_RESPONSES) {
    const re = new RegExp(`\\b${neg}\\b`);
    if (re.test(normalized) && normalized.length < 30) {
      return { accepted: false, confidence: 'low' };
    }
  }

  return { accepted: null, confidence: 'low' };
}

/**
 * Monta registro de consentimento para persistir.
 * @param {string} sourceId
 * @param {string} tenantId
 * @param {boolean} accepted
 * @param {string} channel
 * @returns {object}
 */
function buildConsentRecord(sourceId, tenantId, accepted, channel = 'unknown') {
  return {
    tenant_id: tenantId,
    source_id: sourceId,
    consent_given: accepted,
    consent_text: CONSENT_TEXT,
    consent_version: CONSENT_VERSION,
    channel,
    collected_at: new Date().toISOString(),
  };
}

/**
 * Mensagem de confirmação de exclusão de dados.
 * @returns {string}
 */
function buildDataExclusionConfirmation() {
  return 'Seus dados foram excluídos do nosso sistema conforme solicitado. Se precisar de atendimento no futuro, será necessário fornecer seus dados novamente. Obrigado!';
}

/**
 * Mensagem quando paciente recusa consentimento.
 * @returns {string}
 */
function buildConsentRefusalMessage() {
  return 'Entendido. Sem o consentimento, não podemos prosseguir com o atendimento automatizado. Se mudar de ideia, é só enviar uma mensagem. Obrigado!';
}

/**
 * Gera query SQL para revogar consentimento do titular.
 * @param {string} sourceId
 * @param {string} tenantId
 * @returns {{ sql: string, params: string[] }}
 */
function buildRevokeConsentQuery(sourceId, tenantId) {
  if (!sourceId || !tenantId) {
    return null;
  }
  return {
    sql: `UPDATE consent_records SET revoked_at = NOW() WHERE source_id = $1 AND tenant_id = $2 AND revoked_at IS NULL`,
    params: [sourceId, tenantId],
  };
}

/**
 * Mensagem de confirmação de revogação.
 * @returns {string}
 */
function buildRevocationConfirmation() {
  return 'Seu consentimento foi revogado. Não processaremos mais seus dados para atendimento automatizado. Dados já coletados serão excluídos conforme nossa política de retenção. Se precisar de algo, procure a clínica diretamente.';
}

/**
 * Verifica se o titular precisa re-consentir (versão mudou).
 * @param {string} storedVersion - versão do consentimento armazenado
 * @param {string} currentVersion - versão atual do sistema
 * @returns {boolean}
 */
function needsReConsent(storedVersion, currentVersion) {
  if (!storedVersion) return true;
  if (!currentVersion) return false;
  return storedVersion !== currentVersion;
}

module.exports = {
  buildConsentMessage,
  parseConsentResponse,
  buildConsentRecord,
  buildDataExclusionConfirmation,
  buildConsentRefusalMessage,
  buildRevokeConsentQuery,
  buildRevocationConfirmation,
  needsReConsent,
  CONSENT_TEXT,
  CONSENT_VERSION,
};
