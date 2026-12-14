/**
 * TESTES: Pós-Whisper / processamento de transcrição
 */

const { processTranscriptionResult } = require('./process-transcription');

describe('processTranscriptionResult', () => {
  const baseNormalizeData = {
    tenant_id: 'tenant-1',
    source_id: '123',
    nome: 'Edu',
    tipo: 'audioMessage',
    channel: 'telegram',
    message_id: '42',
    raw_payload: { foo: 'bar' },
  };

  it('usa texto transcrito quando Whisper retorna conteúdo válido', () => {
    const result = processTranscriptionResult({ text: '  quero marcar consulta  ' }, baseNormalizeData);

    expect(result.mensagem).toBe('quero marcar consulta');
    expect(result.whisper_failed).toBe(false);
    expect(result.original_type).toBe('audioMessage');
  });

  it('faz fallback amigável quando Whisper retorna vazio', () => {
    const result = processTranscriptionResult({ text: '' }, baseNormalizeData);

    expect(result.mensagem).toContain('digitar');
    expect(result.whisper_failed).toBe(true);
    expect(result.whisper_error).toBe('empty_transcription');
  });

  it('faz fallback amigável quando Whisper retorna null', () => {
    const result = processTranscriptionResult(null, baseNormalizeData);

    expect(result.mensagem).toContain('digitar');
    expect(result.whisper_failed).toBe(true);
  });

  it('não explode com normalizeData ausente', () => {
    const result = processTranscriptionResult({ text: '' }, null);

    expect(result.mensagem).toContain('digitar');
    expect(result.whisper_failed).toBe(true);
    expect(result.source_id).toBe('');
    expect(result.channel).toBe('unknown');
  });
});
