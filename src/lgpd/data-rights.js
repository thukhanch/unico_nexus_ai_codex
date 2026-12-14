/**
 * NODE: Direitos do Titular LGPD
 * CAMADA: LGPD
 * O QUE FAZ: Detecta solicitações de direitos do titular e gera respostas/queries
 * ENTRADA: mensagem do paciente, sourceId, tenantId
 * SAÍDA: { triggered, right, response?, queries? }
 *
 * Direitos implementados (Art. 18):
 *   - "meus dados" → resumo do que está armazenado
 *   - "revogar" / "revogar consentimento" → revoga consentimento
 *   - "excluir meus dados" → exclusão (delega para data-exclusion.js)
 *   - "exportar meus dados" → portabilidade (delega para data-portability.js)
 *   - "falar com humano sobre decisão" → Art. 20 revisão
 */

const RIGHTS_TRIGGERS = {
  access: ['meus dados', 'quais dados', 'que dados vocês têm', 'que dados voces tem', 'meus direitos'],
  revoke: ['revogar', 'revogar consentimento', 'retirar consentimento', 'cancelar consentimento'],
  delete: ['excluir meus dados', 'apagar meus dados', 'deletar meus dados', 'quero exclusão', 'quero exclusao'],
  portability: ['exportar meus dados', 'portabilidade', 'quero meus dados em arquivo', 'baixar meus dados'],
  review: [
    'falar com humano sobre decisão',
    'falar com humano sobre decisao',
    'revisar decisão',
    'revisar decisao',
    'não concordo com a decisão',
    'nao concordo com a decisao',
  ],
};

// Ordem importa: mais específicos primeiro (evita "meus dados" capturar "excluir meus dados")
const RIGHTS_CHECK_ORDER = ['delete', 'portability', 'revoke', 'review', 'access'];

const ACCESS_RESPONSE = [
  '*Seus dados armazenados:*',
  '',
  '• *Identificação:* telefone (usado para identificar você no chat)',
  '• *Mensagens:* histórico de conversa (retido por 90 dias)',
  '• *Agendamentos:* consultas agendadas (retido por 2 anos)',
  '• *Consentimento:* registro do seu aceite (retido indefinidamente por obrigação legal)',
  '',
  '*Seus direitos:*',
  '• Responda "exportar meus dados" para receber seus dados em formato digital',
  '• Responda "excluir meus dados" para solicitar exclusão',
  '• Responda "revogar consentimento" para parar o processamento',
  '• Responda "falar com humano sobre decisão" para revisão de decisão automatizada',
].join('\n');

const REVOKE_CONFIRMATION_PROMPT =
  'Tem certeza que deseja revogar seu consentimento? Isso interromperá o atendimento automatizado. (sim/não)';

const REVIEW_RESPONSE =
  'Entendido. Vou transferir você para um atendente humano que poderá revisar qualquer decisão tomada pelo sistema. Um momento, por favor.';

/**
 * Detecta se a mensagem é uma solicitação de direito do titular.
 * @param {string} text - mensagem do paciente
 * @returns {{ triggered: boolean, right: string|null }}
 */
function detectRightsRequest(text) {
  if (!text || typeof text !== 'string') {
    return { triggered: false, right: null };
  }

  const normalized = text
    .trim()
    .toLowerCase()
    .replace(/[.!?,]/g, '');

  for (const right of RIGHTS_CHECK_ORDER) {
    const triggers = RIGHTS_TRIGGERS[right];
    for (const trigger of triggers) {
      if (normalized === trigger || normalized.includes(trigger)) {
        return { triggered: true, right };
      }
    }
  }

  return { triggered: false, right: null };
}

/**
 * Gera resposta para solicitação de direito.
 * @param {string} right - tipo de direito detectado
 * @param {string} sourceId
 * @param {string} tenantId
 * @returns {{ response: string, action: string, escalate?: boolean }}
 */
function handleRightsRequest(right, sourceId, tenantId) {
  if (!sourceId || !tenantId) {
    return { response: 'Não foi possível identificar seus dados. Tente novamente.', action: 'error' };
  }

  switch (right) {
    case 'access':
      return { response: ACCESS_RESPONSE, action: 'inform' };

    case 'revoke':
      return { response: REVOKE_CONFIRMATION_PROMPT, action: 'confirm_revoke' };

    case 'delete':
      return {
        response: 'Vou iniciar o processo de exclusão dos seus dados. Isso é irreversível. Confirma? (sim/não)',
        action: 'confirm_delete',
      };

    case 'portability':
      return {
        response: 'Vou preparar a exportação dos seus dados. Você receberá um resumo em formato texto em instantes.',
        action: 'export',
      };

    case 'review':
      return { response: REVIEW_RESPONSE, action: 'escalate', escalate: true };

    default:
      return {
        response: 'Não entendi sua solicitação. Responda "meus dados" para ver suas opções.',
        action: 'unknown',
      };
  }
}

module.exports = {
  detectRightsRequest,
  handleRightsRequest,
  RIGHTS_TRIGGERS,
  ACCESS_RESPONSE,
  REVOKE_CONFIRMATION_PROMPT,
  REVIEW_RESPONSE,
};
