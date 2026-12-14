/**
 * Pós-Whisper: aplica transcrição válida ou fallback seguro.
 */

const { formatTranscription, buildFallbackMessage } = require('./whisper');

function normalizeBaseData(normalizeData) {
  return {
    tenant_id: normalizeData?.tenant_id || '00000000-0000-0000-0000-000000000001',
    source_id: normalizeData?.source_id || '',
    nome: normalizeData?.nome || '',
    tipo: normalizeData?.tipo || 'audioMessage',
    channel: normalizeData?.channel || 'unknown',
    message_id: normalizeData?.message_id || '',
    raw_payload: normalizeData?.raw_payload || null,
  };
}

function processTranscriptionResult(whisperResponse, normalizeData) {
  const base = normalizeBaseData(normalizeData);
  const formatted = formatTranscription(whisperResponse);

  if (!formatted.success) {
    return {
      ...base,
      mensagem: buildFallbackMessage('empty_transcription'),
      whisper_failed: true,
      whisper_error: 'empty_transcription',
    };
  }

  return {
    ...base,
    mensagem: formatted.text,
    whisper_failed: false,
    original_type: base.tipo,
  };
}

module.exports = { processTranscriptionResult };
