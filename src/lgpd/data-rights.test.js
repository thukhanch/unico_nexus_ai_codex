const {
  detectRightsRequest,
  handleRightsRequest,
  ACCESS_RESPONSE,
  REVOKE_CONFIRMATION_PROMPT,
  REVIEW_RESPONSE,
} = require('./data-rights');

describe('data-rights', () => {
  describe('detectRightsRequest', () => {
    it('detecta "meus dados" como access', () => {
      expect(detectRightsRequest('meus dados')).toEqual({ triggered: true, right: 'access' });
    });

    it('detecta "quais dados vocês têm" como access', () => {
      expect(detectRightsRequest('quais dados vocês têm')).toEqual({ triggered: true, right: 'access' });
    });

    it('detecta "revogar consentimento" como revoke', () => {
      expect(detectRightsRequest('revogar consentimento')).toEqual({ triggered: true, right: 'revoke' });
    });

    it('detecta "revogar" sozinho como revoke', () => {
      expect(detectRightsRequest('revogar')).toEqual({ triggered: true, right: 'revoke' });
    });

    it('detecta "excluir meus dados" como delete', () => {
      expect(detectRightsRequest('excluir meus dados')).toEqual({ triggered: true, right: 'delete' });
    });

    it('detecta "exportar meus dados" como portability', () => {
      expect(detectRightsRequest('exportar meus dados')).toEqual({ triggered: true, right: 'portability' });
    });

    it('detecta "falar com humano sobre decisão" como review', () => {
      expect(detectRightsRequest('falar com humano sobre decisão')).toEqual({ triggered: true, right: 'review' });
    });

    it('detecta variação sem acento', () => {
      expect(detectRightsRequest('falar com humano sobre decisao')).toEqual({ triggered: true, right: 'review' });
    });

    it('não detecta mensagem normal', () => {
      expect(detectRightsRequest('quero agendar uma consulta')).toEqual({ triggered: false, right: null });
    });

    it('não detecta input vazio', () => {
      expect(detectRightsRequest('')).toEqual({ triggered: false, right: null });
    });

    it('não detecta null', () => {
      expect(detectRightsRequest(null)).toEqual({ triggered: false, right: null });
    });

    it('detecta com pontuação', () => {
      expect(detectRightsRequest('meus dados!')).toEqual({ triggered: true, right: 'access' });
    });

    it('detecta case insensitive', () => {
      expect(detectRightsRequest('MEUS DADOS')).toEqual({ triggered: true, right: 'access' });
    });

    it('detecta dentro de frase maior', () => {
      expect(detectRightsRequest('quero saber sobre meus dados por favor')).toEqual({
        triggered: true,
        right: 'access',
      });
    });
  });

  describe('handleRightsRequest', () => {
    it('retorna ACCESS_RESPONSE para access', () => {
      const result = handleRightsRequest('access', 'user1', 'tenant1');
      expect(result.response).toBe(ACCESS_RESPONSE);
      expect(result.action).toBe('inform');
    });

    it('retorna prompt de confirmação para revoke', () => {
      const result = handleRightsRequest('revoke', 'user1', 'tenant1');
      expect(result.response).toBe(REVOKE_CONFIRMATION_PROMPT);
      expect(result.action).toBe('confirm_revoke');
    });

    it('retorna confirmação para delete', () => {
      const result = handleRightsRequest('delete', 'user1', 'tenant1');
      expect(result.action).toBe('confirm_delete');
    });

    it('retorna export para portability', () => {
      const result = handleRightsRequest('portability', 'user1', 'tenant1');
      expect(result.action).toBe('export');
    });

    it('retorna escalate para review', () => {
      const result = handleRightsRequest('review', 'user1', 'tenant1');
      expect(result.response).toBe(REVIEW_RESPONSE);
      expect(result.action).toBe('escalate');
      expect(result.escalate).toBe(true);
    });

    it('retorna erro sem sourceId', () => {
      const result = handleRightsRequest('access', '', 'tenant1');
      expect(result.action).toBe('error');
    });

    it('retorna erro sem tenantId', () => {
      const result = handleRightsRequest('access', 'user1', '');
      expect(result.action).toBe('error');
    });

    it('retorna unknown para right desconhecido', () => {
      const result = handleRightsRequest('invalid', 'user1', 'tenant1');
      expect(result.action).toBe('unknown');
    });
  });
});
