// tests/functions/parser.test.js
const { parseAction } = require('./parser');

describe('parseAction', () => {

  describe('quando LLM responde com [AGENDAR]', () => {

    it('extrai todos os campos obrigatórios', () => {
      const response = 'Vou agendar pra você! [AGENDAR nome=João data=2026-05-20 hora=14:00 profissional=Dra. Ana]';
      const result = parseAction(response);

      expect(result.action).toBe('agendar');
      expect(result.data.nome).toBe('João');
      expect(result.data.data).toBe('2026-05-20');
      expect(result.data.hora).toBe('14:00');
      expect(result.data.profissional).toBe('Dra. Ana');
    });

    it('retorna erro se campo obrigatório falta', () => {
      const response = '[AGENDAR nome=João]';
      const result = parseAction(response);

      expect(result.action).toBe(null);
      expect(result.error).toBe('campos_obrigatorios_faltando');
      expect(result.campos_faltando).toContain('data');
      expect(result.campos_faltando).toContain('hora');
    });

    it('funciona com campos em qualquer ordem', () => {
      const response = '[AGENDAR hora=09:30 profissional=Dr. João nome=Maria data=2026-06-01]';
      const result = parseAction(response);

      expect(result.action).toBe('agendar');
      expect(result.data.nome).toBe('Maria');
      expect(result.data.data).toBe('2026-06-01');
      expect(result.data.hora).toBe('09:30');
      expect(result.data.profissional).toBe('Dr. João');
    });
  });

  describe('quando LLM responde sem tag', () => {

    it('retorna action null (resposta normal)', () => {
      const response = 'Olá! Como posso ajudar você hoje?';
      const result = parseAction(response);

      expect(result.action).toBe(null);
      expect(result.error).toBeUndefined();
    });
  });

  describe('edge cases', () => {

    it('ignora tag dentro de código/citação (backticks)', () => {
      const response = 'O formato é: `[AGENDAR nome=X]` mas não vou agendar agora.';
      const result = parseAction(response);

      expect(result.action).toBe(null);
    });

    it('lida com caracteres especiais no nome', () => {
      const response = '[AGENDAR nome=María José data=2026-05-20 hora=09:30 profissional=Dr. João]';
      const result = parseAction(response);

      expect(result.action).toBe('agendar');
      expect(result.data.nome).toBe('María José');
    });

    it('lida com múltiplas tags — processa apenas a primeira', () => {
      const response = '[AGENDAR nome=Ana data=2026-05-20 hora=10:00 profissional=Dr. X] [AGENDAR nome=Bob data=2026-05-21 hora=11:00 profissional=Dr. Y]';
      const result = parseAction(response);

      expect(result.action).toBe('agendar');
      expect(result.data.nome).toBe('Ana');
    });

    it('retorna null para tag vazia', () => {
      const response = '[AGENDAR]';
      const result = parseAction(response);

      expect(result.action).toBe(null);
      expect(result.error).toBe('campos_obrigatorios_faltando');
    });

    it('lida com espaços extras entre campos', () => {
      const response = '[AGENDAR  nome=João   data=2026-05-20  hora=14:00   profissional=Dra. Ana]';
      const result = parseAction(response);

      expect(result.action).toBe('agendar');
      expect(result.data.nome).toBe('João');
    });
  });

  describe('quando LLM responde com [CANCELAR]', () => {

    it('extrai appointment_id e motivo', () => {
      const response = 'Entendido, vou cancelar. [CANCELAR appointment_id=abc-123 motivo=paciente solicitou]';
      const result = parseAction(response);

      expect(result.action).toBe('cancelar');
      expect(result.data.appointment_id).toBe('abc-123');
      expect(result.data.motivo).toBe('paciente solicitou');
    });

    it('retorna erro se appointment_id falta', () => {
      const response = '[CANCELAR motivo=desistiu]';
      const result = parseAction(response);

      expect(result.action).toBe(null);
      expect(result.error).toBe('campos_obrigatorios_faltando');
      expect(result.campos_faltando).toContain('appointment_id');
    });

    it('retorna erro se motivo falta', () => {
      const response = '[CANCELAR appointment_id=abc-123]';
      const result = parseAction(response);

      expect(result.action).toBe(null);
      expect(result.error).toBe('campos_obrigatorios_faltando');
      expect(result.campos_faltando).toContain('motivo');
    });
  });

  describe('quando LLM responde com [REAGENDAR]', () => {

    it('extrai appointment_id, nova_data e nova_hora', () => {
      const response = 'Vou reagendar! [REAGENDAR appointment_id=abc-123 nova_data=2026-05-25 nova_hora=15:00]';
      const result = parseAction(response);

      expect(result.action).toBe('reagendar');
      expect(result.data.appointment_id).toBe('abc-123');
      expect(result.data.nova_data).toBe('2026-05-25');
      expect(result.data.nova_hora).toBe('15:00');
    });

    it('retorna erro se nova_data falta', () => {
      const response = '[REAGENDAR appointment_id=abc-123 nova_hora=15:00]';
      const result = parseAction(response);

      expect(result.action).toBe(null);
      expect(result.error).toBe('campos_obrigatorios_faltando');
      expect(result.campos_faltando).toContain('nova_data');
    });

    it('retorna erro se appointment_id falta', () => {
      const response = '[REAGENDAR nova_data=2026-05-25 nova_hora=15:00]';
      const result = parseAction(response);

      expect(result.action).toBe(null);
      expect(result.error).toBe('campos_obrigatorios_faltando');
      expect(result.campos_faltando).toContain('appointment_id');
    });
  });
});
