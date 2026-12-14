/**
 * TESTES: Whisper Audio Handler
 * CAMADA: 3 (Whisper transcrição áudio)
 *
 * Testa a lógica de formatação e fallback da transcrição de áudio.
 * Os HTTP requests (download + Groq API) são testados via red team.
 */

const { formatTranscription, buildFallbackMessage, isValidAudio } = require('./whisper');

describe('formatTranscription', () => {

  describe('quando Whisper retorna texto válido', () => {

    it('retorna o texto limpo (sem espaços extras)', () => {
      const whisperResponse = { text: '  Quero agendar uma consulta para terça  ' };
      const result = formatTranscription(whisperResponse);

      expect(result.success).toBe(true);
      expect(result.text).toBe('Quero agendar uma consulta para terça');
    });

    it('retorna texto mesmo com pontuação do Whisper', () => {
      const whisperResponse = { text: 'Olá, gostaria de marcar uma consulta.' };
      const result = formatTranscription(whisperResponse);

      expect(result.success).toBe(true);
      expect(result.text).toBe('Olá, gostaria de marcar uma consulta.');
    });
  });

  describe('quando Whisper retorna vazio ou erro', () => {

    it('retorna fallback se texto vazio', () => {
      const whisperResponse = { text: '' };
      const result = formatTranscription(whisperResponse);

      expect(result.success).toBe(false);
      expect(result.text).toBe('');
    });

    it('retorna fallback se response null', () => {
      const result = formatTranscription(null);

      expect(result.success).toBe(false);
      expect(result.text).toBe('');
    });

    it('retorna fallback se response sem campo text', () => {
      const result = formatTranscription({ error: 'timeout' });

      expect(result.success).toBe(false);
      expect(result.text).toBe('');
    });
  });
});

describe('buildFallbackMessage', () => {

  it('retorna mensagem padrão pro paciente', () => {
    const msg = buildFallbackMessage();

    expect(msg).toContain('áudio');
    expect(msg).toContain('digitar');
  });

  it('mensagem não expõe erro técnico', () => {
    const msg = buildFallbackMessage('GROQ_TIMEOUT');

    expect(msg).not.toContain('GROQ');
    expect(msg).not.toContain('timeout');
    expect(msg).not.toContain('error');
  });
});

describe('isValidAudio', () => {

  it('aceita audioMessage', () => {
    expect(isValidAudio('audioMessage')).toBe(true);
  });

  it('aceita ptt (push-to-talk)', () => {
    expect(isValidAudio('pttMessage')).toBe(true);
  });

  it('rejeita texto', () => {
    expect(isValidAudio('conversation')).toBe(false);
  });

  it('rejeita imagem', () => {
    expect(isValidAudio('imageMessage')).toBe(false);
  });

  it('rejeita null/undefined', () => {
    expect(isValidAudio(null)).toBe(false);
    expect(isValidAudio(undefined)).toBe(false);
  });
});
