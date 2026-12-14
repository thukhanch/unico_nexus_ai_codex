const { checkRateLimit, cleanupOldEvents, getRateLimitConfig, DEFAULT_CONFIG } = require('./rate-limit-db');

describe('rate-limit-db', () => {
  // Mock dbQuery that simulates PostgreSQL behavior
  function createMockDb() {
    const events = [];
    return {
      events,
      query: async (sql, params) => {
        if (sql.includes('INSERT INTO rate_limit_events')) {
          const [sourceId, tenantId, createdAt] = params;
          events.push({ source_id: sourceId, tenant_id: tenantId, created_at: createdAt });

          const windowStart = new Date(params[3]);
          const burstStart = new Date(params[4]);

          const windowCount = events.filter(
            (e) => e.source_id === sourceId && e.tenant_id === tenantId && new Date(e.created_at) >= windowStart,
          ).length;
          const burstCount = events.filter(
            (e) => e.source_id === sourceId && e.tenant_id === tenantId && new Date(e.created_at) >= burstStart,
          ).length;

          return { rows: [{ window_count: String(windowCount), burst_count: String(burstCount) }] };
        }
        if (sql.includes('DELETE FROM rate_limit_events')) {
          const cutoff = params[0];
          const before = events.length;
          const remaining = events.filter((e) => new Date(e.created_at) >= new Date(cutoff));
          events.length = 0;
          events.push(...remaining);
          return { rows: [], rowCount: before - remaining.length };
        }
        return { rows: [] };
      },
    };
  }

  describe('getRateLimitConfig', () => {
    it('retorna defaults quando config é null', () => {
      expect(getRateLimitConfig(null)).toEqual(DEFAULT_CONFIG);
    });

    it('retorna defaults quando config é undefined', () => {
      expect(getRateLimitConfig(undefined)).toEqual(DEFAULT_CONFIG);
    });

    it('usa valores do tenant quando fornecidos', () => {
      const config = getRateLimitConfig({ rate_limit_per_minute: 10, rate_limit_burst: 3 });
      expect(config.maxPerMinute).toBe(10);
      expect(config.burstMax).toBe(3);
      expect(config.burstWindowMs).toBe(DEFAULT_CONFIG.burstWindowMs);
    });
  });

  describe('checkRateLimit', () => {
    it('permite primeira requisição', async () => {
      const db = createMockDb();
      const result = await checkRateLimit('user1', 'tenant1', DEFAULT_CONFIG, db.query);
      expect(result.allowed).toBe(true);
      expect(result.remaining).toBe(DEFAULT_CONFIG.maxPerMinute - 1);
    });

    it('rejeita quando sourceId é vazio', async () => {
      const db = createMockDb();
      const result = await checkRateLimit('', 'tenant1', DEFAULT_CONFIG, db.query);
      expect(result.allowed).toBe(false);
      expect(result.reason).toBe('invalid_source_id');
    });

    it('rejeita quando tenantId é vazio', async () => {
      const db = createMockDb();
      const result = await checkRateLimit('user1', '', DEFAULT_CONFIG, db.query);
      expect(result.allowed).toBe(false);
      expect(result.reason).toBe('invalid_tenant_id');
    });

    it('rejeita quando sourceId é null', async () => {
      const db = createMockDb();
      const result = await checkRateLimit(null, 'tenant1', DEFAULT_CONFIG, db.query);
      expect(result.allowed).toBe(false);
      expect(result.reason).toBe('invalid_source_id');
    });

    it('bloqueia após exceder burst limit', async () => {
      const db = createMockDb();
      const config = { ...DEFAULT_CONFIG, burstMax: 3, burstWindowMs: 60000 };

      for (let i = 0; i < 3; i++) {
        await checkRateLimit('user1', 'tenant1', config, db.query);
      }

      const result = await checkRateLimit('user1', 'tenant1', config, db.query);
      expect(result.allowed).toBe(false);
      expect(result.reason).toBe('burst_limit_exceeded');
    });

    it('bloqueia após exceder per-minute limit', async () => {
      const db = createMockDb();
      const config = { ...DEFAULT_CONFIG, maxPerMinute: 5, burstMax: 100 };

      for (let i = 0; i < 5; i++) {
        await checkRateLimit('user1', 'tenant1', config, db.query);
      }

      const result = await checkRateLimit('user1', 'tenant1', config, db.query);
      expect(result.allowed).toBe(false);
      expect(result.reason).toBe('per_minute_limit_exceeded');
    });

    it('isola por tenant (tenant diferente não é bloqueado)', async () => {
      const db = createMockDb();
      const config = { ...DEFAULT_CONFIG, burstMax: 2, burstWindowMs: 60000 };

      // Flood tenant1
      for (let i = 0; i < 3; i++) {
        await checkRateLimit('user1', 'tenant1', config, db.query);
      }

      // tenant2 deve estar livre
      const result = await checkRateLimit('user1', 'tenant2', config, db.query);
      expect(result.allowed).toBe(true);
    });

    it('isola por sourceId (user diferente não é bloqueado)', async () => {
      const db = createMockDb();
      const config = { ...DEFAULT_CONFIG, burstMax: 2, burstWindowMs: 60000 };

      // Flood user1
      for (let i = 0; i < 3; i++) {
        await checkRateLimit('user1', 'tenant1', config, db.query);
      }

      // user2 deve estar livre
      const result = await checkRateLimit('user2', 'tenant1', config, db.query);
      expect(result.allowed).toBe(true);
    });

    it('retorna resetAt no futuro', async () => {
      const db = createMockDb();
      const before = Date.now();
      const result = await checkRateLimit('user1', 'tenant1', DEFAULT_CONFIG, db.query);
      expect(result.resetAt).toBeGreaterThan(before);
    });

    it('usa DEFAULT_CONFIG quando config é null', async () => {
      const db = createMockDb();
      const result = await checkRateLimit('user1', 'tenant1', null, db.query);
      expect(result.allowed).toBe(true);
    });
  });

  describe('cleanupOldEvents', () => {
    it('remove eventos antigos', async () => {
      const db = createMockDb();
      // Insert old event
      db.events.push({
        source_id: 'user1',
        tenant_id: 'tenant1',
        created_at: new Date(Date.now() - 600000).toISOString(), // 10 min ago
      });
      // Insert recent event
      db.events.push({
        source_id: 'user1',
        tenant_id: 'tenant1',
        created_at: new Date().toISOString(),
      });

      await cleanupOldEvents(db.query, 300000); // 5 min retention
      expect(db.events.length).toBe(1);
    });

    it('não remove eventos recentes', async () => {
      const db = createMockDb();
      db.events.push({
        source_id: 'user1',
        tenant_id: 'tenant1',
        created_at: new Date().toISOString(),
      });

      await cleanupOldEvents(db.query, 300000);
      expect(db.events.length).toBe(1);
    });
  });
});
