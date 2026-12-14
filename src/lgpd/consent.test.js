const {
  buildConsentMessage,
  parseConsentResponse,
  buildConsentRecord,
  buildDataExclusionConfirmation,
  buildConsentRefusalMessage,
  buildRevokeConsentQuery,
  buildRevocationConfirmation,
  needsReConsent,
  CONSENT_TEXT,
  CONSENT_VERSION,
} = require('./consent');

describe('consent', () => {
  describe('buildConsentMessage', () => {
    it('retorna texto de consentimento', () => {
      const msg = buildConsentMessage();
      expect(msg).toContain('consentimento');
      expect(msg).toContain('sim/não');
    });
  });

  describe('parseConsentResponse', () => {
    it.each(['sim', 'aceito', 'concordo', 'ok', 'pode', 'claro', 'tudo bem'])('aceita "%s" como positivo', (text) => {
      const result = parseConsentResponse(text);
      expect(result.accepted).toBe(true);
      expect(result.confidence).toBe('high');
    });

    it.each(['não', 'nao', 'recuso', 'nego', 'no', 'n'])('aceita "%s" como negativo', (text) => {
      const result = parseConsentResponse(text);
      expect(result.accepted).toBe(false);
      expect(result.confidence).toBe('high');
    });

    it('retorna null para texto ambíguo', () => {
      const result = parseConsentResponse('talvez amanhã eu decida');
      expect(result.accepted).toBe(null);
    });

    it('retorna null para null', () => {
      expect(parseConsentResponse(null).accepted).toBe(null);
    });

    it('retorna null para string vazia', () => {
      expect(parseConsentResponse('').accepted).toBe(null);
    });

    it('ignora pontuação', () => {
      expect(parseConsentResponse('sim!').accepted).toBe(true);
      expect(parseConsentResponse('não.').accepted).toBe(false);
    });

    it('é case insensitive', () => {
      expect(parseConsentResponse('SIM').accepted).toBe(true);
      expect(parseConsentResponse('NÃO').accepted).toBe(false);
    });
  });

  describe('buildConsentRecord', () => {
    it('monta registro com todos os campos', () => {
      const record = buildConsentRecord('user1', 'tenant1', true, 'telegram');
      expect(record.tenant_id).toBe('tenant1');
      expect(record.source_id).toBe('user1');
      expect(record.consent_given).toBe(true);
      expect(record.consent_text).toBe(CONSENT_TEXT);
      expect(record.channel).toBe('telegram');
      expect(record.collected_at).toBeDefined();
    });

    it('usa channel unknown como default', () => {
      const record = buildConsentRecord('user1', 'tenant1', false);
      expect(record.channel).toBe('unknown');
    });
  });

  describe('buildDataExclusionConfirmation', () => {
    it('retorna mensagem de exclusão', () => {
      expect(buildDataExclusionConfirmation()).toContain('excluídos');
    });
  });

  describe('buildConsentRefusalMessage', () => {
    it('retorna mensagem de recusa educada', () => {
      expect(buildConsentRefusalMessage()).toContain('consentimento');
    });
  });

  describe('buildRevokeConsentQuery', () => {
    it('gera query SQL com params corretos', () => {
      const result = buildRevokeConsentQuery('user1', 'tenant1');
      expect(result.sql).toContain('UPDATE consent_records');
      expect(result.sql).toContain('revoked_at');
      expect(result.params).toEqual(['user1', 'tenant1']);
    });

    it('retorna null sem sourceId', () => {
      expect(buildRevokeConsentQuery('', 'tenant1')).toBeNull();
    });

    it('retorna null sem tenantId', () => {
      expect(buildRevokeConsentQuery('user1', '')).toBeNull();
    });

    it('retorna null com ambos vazios', () => {
      expect(buildRevokeConsentQuery(null, null)).toBeNull();
    });
  });

  describe('buildRevocationConfirmation', () => {
    it('retorna mensagem de confirmação de revogação', () => {
      const msg = buildRevocationConfirmation();
      expect(msg).toContain('revogado');
      expect(msg).toContain('Não processaremos');
    });
  });

  describe('needsReConsent', () => {
    it('retorna true quando versão mudou', () => {
      expect(needsReConsent('1.0', '2.0')).toBe(true);
    });

    it('retorna false quando versão é igual', () => {
      expect(needsReConsent('2.0', '2.0')).toBe(false);
    });

    it('retorna true quando stored é null', () => {
      expect(needsReConsent(null, '2.0')).toBe(true);
    });

    it('retorna true quando stored é undefined', () => {
      expect(needsReConsent(undefined, '2.0')).toBe(true);
    });

    it('retorna false quando current é null', () => {
      expect(needsReConsent('1.0', null)).toBe(false);
    });
  });

  describe('CONSENT_VERSION', () => {
    it('é 2.0', () => {
      expect(CONSENT_VERSION).toBe('2.0');
    });
  });

  describe('CONSENT_TEXT v2.0', () => {
    it('menciona inteligência artificial', () => {
      expect(CONSENT_TEXT).toContain('inteligência artificial');
    });

    it('menciona transferência internacional', () => {
      expect(CONSENT_TEXT).toContain('fora do Brasil');
    });

    it('menciona Google Calendar', () => {
      expect(CONSENT_TEXT).toContain('Google Calendar');
    });

    it('menciona direitos LGPD Art. 18', () => {
      expect(CONSENT_TEXT).toContain('Art. 18');
    });

    it('menciona portabilidade', () => {
      expect(CONSENT_TEXT).toContain('portabilidade');
    });

    it('menciona revogação', () => {
      expect(CONSENT_TEXT).toContain('Revogar este consentimento');
    });
  });
});
