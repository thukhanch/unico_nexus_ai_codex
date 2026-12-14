// tests/functions/session.test.js
const { createSession, getSession, isSessionExpired } = require('./manager');

describe('session', () => {

  describe('createSession', () => {

    it('cria sessão com source_id e tenant_id', () => {
      const session = createSession('telegram_123456', 'tenant-001');

      expect(session.source_id).toBe('telegram_123456');
      expect(session.tenant_id).toBe('tenant-001');
      expect(session.created_at).toBeDefined();
      expect(session.last_activity).toBeDefined();
      expect(session.id).toBeDefined();
    });

    it('gera ID único para cada sessão', () => {
      const s1 = createSession('telegram_123', 'tenant-001');
      const s2 = createSession('telegram_123', 'tenant-001');

      expect(s1.id).not.toBe(s2.id);
    });
  });

  describe('getSession', () => {

    it('retorna sessão existente pelo source_id e tenant_id', () => {
      const sessions = {};
      const created = createSession('telegram_456', 'tenant-001');
      sessions[`tenant-001:telegram_456`] = created;

      const found = getSession(sessions, 'telegram_456', 'tenant-001');

      expect(found).toBe(created);
    });

    it('retorna null se sessão não existe', () => {
      const sessions = {};
      const found = getSession(sessions, 'telegram_999', 'tenant-001');

      expect(found).toBe(null);
    });

    it('retorna null se sessão existe mas é de outro tenant', () => {
      const sessions = {};
      const created = createSession('telegram_456', 'tenant-001');
      sessions[`tenant-001:telegram_456`] = created;

      const found = getSession(sessions, 'telegram_456', 'tenant-002');

      expect(found).toBe(null);
    });
  });

  describe('isSessionExpired', () => {

    it('retorna false se sessão tem menos de 30 minutos', () => {
      const session = createSession('telegram_123', 'tenant-001');
      // Sessão acabou de ser criada
      expect(isSessionExpired(session)).toBe(false);
    });

    it('retorna true se sessão tem mais de 30 minutos sem atividade', () => {
      const session = createSession('telegram_123', 'tenant-001');
      // Simula 31 minutos atrás
      session.last_activity = new Date(Date.now() - 31 * 60 * 1000).toISOString();

      expect(isSessionExpired(session)).toBe(true);
    });

    it('retorna true se sessão tem exatamente 30 minutos', () => {
      const session = createSession('telegram_123', 'tenant-001');
      session.last_activity = new Date(Date.now() - 30 * 60 * 1000).toISOString();

      expect(isSessionExpired(session)).toBe(true);
    });
  });
});
