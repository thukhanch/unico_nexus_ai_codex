/**
 * TESTES: Hardening de input/canal/fallback
 * CAMADA: 1/2/4 (input normalizado + fallback operacional)
 */

const {
  normalizeIncomingPayload,
  buildUnsupportedTypeMessage,
  buildRateLimitMessage,
  buildLlmFallbackPayload,
} = require('./hardening');

describe('normalizeIncomingPayload', () => {
  it('normaliza texto Telegram válido', () => {
    const payload = {
      message: {
        message_id: 10,
        text: 'oi',
        from: { first_name: 'Edu' },
        chat: { id: 123 },
      },
    };

    const result = normalizeIncomingPayload(payload, 'tenant-1');

    expect(result.isSupported).toBe(true);
    expect(result.channel).toBe('telegram');
    expect(result.source_id).toBe('123');
    expect(result.tipo).toBe('conversation');
    expect(result.mensagem).toBe('oi');
  });

  it('marca payload vazio como inválido sem explodir', () => {
    const result = normalizeIncomingPayload(null, 'tenant-1');

    expect(result.isSupported).toBe(false);
    expect(result.invalidReason).toBe('empty_payload');
    expect(result.channel).toBe('unknown');
  });

  it('marca Telegram sem chat_id como inválido', () => {
    const payload = { message: { text: 'oi', from: { first_name: 'Edu' } } };

    const result = normalizeIncomingPayload(payload, 'tenant-1');

    expect(result.isSupported).toBe(false);
    expect(result.invalidReason).toBe('missing_source_id');
  });

  it('detecta imagem como tipo não suportado para resposta segura', () => {
    const payload = {
      message: {
        message_id: 11,
        photo: [{ file_id: 'abc' }],
        from: { first_name: 'Edu' },
        chat: { id: 123 },
      },
    };

    const result = normalizeIncomingPayload(payload, 'tenant-1');

    expect(result.isSupported).toBe(false);
    expect(result.tipo).toBe('imageMessage');
    expect(result.invalidReason).toBe('unsupported_type');
  });

  it('aceita áudio Telegram como suportado para trilho Whisper', () => {
    const payload = {
      message: {
        message_id: 12,
        voice: { file_id: 'voice-1' },
        from: { first_name: 'Edu' },
        chat: { id: 123 },
      },
    };

    const result = normalizeIncomingPayload(payload, 'tenant-1');

    expect(result.isSupported).toBe(true);
    expect(result.tipo).toBe('audioMessage');
    expect(result.mensagem).toBe('');
  });
});

describe('mensagens operacionais', () => {
  it('gera mensagem segura para tipo não suportado', () => {
    const msg = buildUnsupportedTypeMessage('imageMessage');

    expect(msg).toContain('áudio');
    expect(msg).toContain('texto');
    expect(msg).not.toContain('imageMessage');
  });

  it('gera mensagem de rate limit sem detalhe técnico', () => {
    const msg = buildRateLimitMessage();

    expect(msg).toContain('muitas mensagens');
    expect(msg).not.toContain('429');
  });

  it('gera fallback LLM preservando canal/source_id e escondendo erro interno', () => {
    const payload = buildLlmFallbackPayload({
      source_id: '123',
      channel: 'telegram',
      tenant_id: 'tenant-1',
      error: { message: 'provider timeout stacktrace secret' },
    });

    expect(payload.chat_id).toBe('123');
    expect(payload.channel).toBe('telegram');
    expect(payload.tenant_id).toBe('tenant-1');
    expect(payload.text).toContain('instabilidade momentânea');
    expect(payload.text).not.toContain('timeout');
    expect(payload.error_detail).toBe('provider timeout stacktrace secret');
  });
});
