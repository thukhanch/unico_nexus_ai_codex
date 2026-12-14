/**
 * Hardening de entrada/canal/fallback.
 * Funções puras para reduzir lógica frágil espalhada em Code nodes.
 */

const DEFAULT_TENANT_ID = '00000000-0000-0000-0000-000000000001';
const SUPPORTED_TYPES = new Set(['conversation', 'audioMessage']);

function safeString(value) {
  return value == null ? '' : String(value);
}

function detectTelegramType(message) {
  if (message?.voice) return 'audioMessage';
  if (message?.photo) return 'imageMessage';
  return 'conversation';
}

function normalizeIncomingPayload(source, tenantId = DEFAULT_TENANT_ID) {
  if (!source || typeof source !== 'object') {
    return {
      tenant_id: tenantId,
      source_id: '',
      nome: '',
      mensagem: '',
      tipo: 'conversation',
      message_id: '',
      channel: 'unknown',
      isSupported: false,
      invalidReason: 'empty_payload',
    };
  }

  let normalized;

  if (source.message) {
    normalized = {
      tenant_id: tenantId,
      source_id: safeString(source.message?.chat?.id),
      nome: safeString(source.message?.from?.first_name),
      mensagem: safeString(source.message?.text),
      tipo: detectTelegramType(source.message),
      message_id: safeString(source.message?.message_id),
      channel: 'telegram',
    };
  } else if (source.data?.key) {
    const msg = source.data.message || {};
    normalized = {
      tenant_id: tenantId,
      source_id: safeString(source.data?.key?.remoteJid).replace('@s.whatsapp.net', ''),
      nome: safeString(source.data?.pushName),
      mensagem: safeString(msg?.conversation || msg?.extendedTextMessage?.text),
      tipo: msg?.audioMessage ? 'audioMessage' : msg?.imageMessage ? 'imageMessage' : 'conversation',
      message_id: safeString(source.data?.key?.id),
      channel: 'whatsapp',
    };
  } else {
    normalized = {
      tenant_id: tenantId,
      source_id: '',
      nome: '',
      mensagem: '',
      tipo: 'conversation',
      message_id: '',
      channel: 'unknown',
    };
  }

  if (!normalized.source_id) {
    return { ...normalized, isSupported: false, invalidReason: 'missing_source_id' };
  }

  if (!SUPPORTED_TYPES.has(normalized.tipo)) {
    return { ...normalized, isSupported: false, invalidReason: 'unsupported_type' };
  }

  return { ...normalized, isSupported: true, invalidReason: null };
}

function buildUnsupportedTypeMessage() {
  return 'Ainda não consigo processar esse tipo de mídia. Pode me enviar sua mensagem em texto ou áudio?';
}

function buildRateLimitMessage() {
  return 'Você está enviando muitas mensagens. Aguarde um momento antes de continuar. 🕐';
}

function buildLlmFallbackPayload({ source_id = '', channel = 'unknown', tenant_id = DEFAULT_TENANT_ID, error = null } = {}) {
  return {
    text: 'Estou com uma instabilidade momentânea. Sua mensagem foi salva e vou te responder em breve. 🙏',
    chat_id: source_id,
    channel,
    tenant_id,
    source_id,
    error_detail: error?.message || 'Erro desconhecido no LLM',
  };
}

module.exports = {
  DEFAULT_TENANT_ID,
  normalizeIncomingPayload,
  buildUnsupportedTypeMessage,
  buildRateLimitMessage,
  buildLlmFallbackPayload,
};
