const {
  detectEscalation,
  buildHandoffMessage,
  buildEscalationRecord,
  DEFAULT_HANDOFF_MESSAGE,
} = require('./escalation');

describe('handoff/escalation', () => {
  describe('detectEscalation', () => {
    it('retorna false para null/undefined/vazio', () => {
      expect(detectEscalation(null).shouldEscalate).toBe(false);
      expect(detectEscalation(undefined).shouldEscalate).toBe(false);
      expect(detectEscalation('').shouldEscalate).toBe(false);
    });

    it('retorna false para mensagem normal de agendamento', () => {
      const result = detectEscalation('Quero agendar uma consulta para terça');
      expect(result.shouldEscalate).toBe(false);
    });

    it('detecta pedido explícito de humano', () => {
      const result = detectEscalation('Quero falar com alguém de verdade');
      expect(result.shouldEscalate).toBe(true);
      expect(result.reason).toBe('explicit_request');
    });

    it('detecta pedido de atendente', () => {
      const result = detectEscalation('Me passa pra um atendente por favor');
      expect(result.shouldEscalate).toBe(true);
    });

    it('detecta pedido de transferência', () => {
      const result = detectEscalation('Me transfere para a recepção');
      expect(result.shouldEscalate).toBe(true);
    });

    it('detecta ameaça legal', () => {
      const result = detectEscalation('Vou abrir processo contra vocês');
      expect(result.shouldEscalate).toBe(true);
      expect(result.reason).toBe('legal_threat');
    });

    it('detecta menção a Procon', () => {
      const result = detectEscalation('Vou reclamar no procon');
      expect(result.shouldEscalate).toBe(true);
      expect(result.reason).toBe('legal_threat');
    });

    it('detecta reclamação grave', () => {
      const result = detectEscalation('Péssimo atendimento, não resolve nada');
      expect(result.shouldEscalate).toBe(true);
      expect(result.reason).toBe('severe_complaint');
    });

    it('detecta falha repetida', () => {
      const result = detectEscalation('Já tentei três vezes e de novo não funciona');
      expect(result.shouldEscalate).toBe(true);
      expect(result.reason).toBe('repeated_failure');
    });

    it('não escala para frustração leve', () => {
      const result = detectEscalation('Não entendi, pode repetir?');
      expect(result.shouldEscalate).toBe(false);
    });

    it('escala para menção de advogado (falso positivo aceito)', () => {
      const result = detectEscalation('Sou advogado e quero agendar consulta');
      expect(result.shouldEscalate).toBe(true);
      // Falso positivo intencional — melhor escalar do que ignorar ameaça legal real
    });
  });

  describe('buildHandoffMessage', () => {
    it('usa regra do tenant quando disponível', () => {
      const config = { regra_escalonamento: 'Ligue (11) 3333-3333 ou aguarde.' };
      expect(buildHandoffMessage(config)).toBe('Ligue (11) 3333-3333 ou aguarde.');
    });

    it('usa mensagem padrão quando tenant não tem regra', () => {
      expect(buildHandoffMessage({})).toBe(DEFAULT_HANDOFF_MESSAGE);
      expect(buildHandoffMessage(null)).toBe(DEFAULT_HANDOFF_MESSAGE);
    });
  });

  describe('buildEscalationRecord', () => {
    it('monta registro com todos os campos', () => {
      const record = buildEscalationRecord('chat-123', 'tenant-001', 'explicit_request', 'telegram');
      expect(record.tenant_id).toBe('tenant-001');
      expect(record.source_id).toBe('chat-123');
      expect(record.reason).toBe('explicit_request');
      expect(record.channel).toBe('telegram');
      expect(record.escalated_at).toBeDefined();
      expect(record.resolved).toBe(false);
    });

    it('usa unknown quando channel não fornecido', () => {
      const record = buildEscalationRecord('chat-123', 'tenant-001', 'legal_threat');
      expect(record.channel).toBe('unknown');
    });
  });
});
