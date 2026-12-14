/**
 * NODE: Whisper Audio Handler
 * CAMADA: 3 (Whisper transcrição áudio)
 *
 * O QUE FAZ: Funções puras para processar resultado do Whisper e gerar fallback
 * ENTRADA: response do Groq Whisper API
 * SAÍDA: { success: boolean, text: string }
 *
 * EDGE CASES:
 *   - Whisper retorna vazio → success=false, text=''
 *   - Whisper retorna null → success=false, text=''
 *   - Áudio tipo ptt (push-to-talk) → válido
 *   - Tipo não-áudio → inválido
 */

// Tipos de mensagem que são áudio
const AUDIO_TYPES = ['audioMessage', 'pttMessage'];

// Mensagem de fallback pro paciente (nunca expõe erro técnico)
const FALLBACK_MESSAGE = 'Não consegui entender o áudio. Pode digitar sua mensagem?';

/**
 * Formata o resultado da transcrição do Whisper.
 * @param {object|null} whisperResponse - Resposta da API Groq Whisper
 * @returns {{ success: boolean, text: string }}
 */
function formatTranscription(whisperResponse) {
  if (!whisperResponse || typeof whisperResponse !== 'object') {
    return { success: false, text: '' };
  }

  const text = (whisperResponse.text || '').trim();

  if (!text) {
    return { success: false, text: '' };
  }

  return { success: true, text };
}

/**
 * Gera mensagem de fallback pro paciente quando transcrição falha.
 * Nunca expõe detalhes técnicos do erro.
 * @param {string} [_errorCode] - Código interno (ignorado na mensagem)
 * @returns {string}
 */
function buildFallbackMessage(_errorCode) {
  return FALLBACK_MESSAGE;
}

/**
 * Verifica se o tipo de mensagem é áudio válido.
 * @param {string|null|undefined} tipo - Tipo da mensagem (do Normalize Input)
 * @returns {boolean}
 */
function isValidAudio(tipo) {
  if (!tipo || typeof tipo !== 'string') {
    return false;
  }
  return AUDIO_TYPES.includes(tipo);
}

module.exports = { formatTranscription, buildFallbackMessage, isValidAudio, FALLBACK_MESSAGE, AUDIO_TYPES };
