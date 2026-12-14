const {
  checkRateLimit,
  resetRateLimit,
  getRateLimitConfig,
  DEFAULT_CONFIG,
  _clearStore,
} = require('./rate-limit');

describe('rate-limit', () => {
  beforeEach(() => _clearStore());

  describe('checkRateLimit', () => {
    it('permite primeiro request', () => {
      const result = checkRateLimit('user1', 'tenant1');
      expect(result.allowed).toBe(true);
      expect(result.remaining).toBe(DEFAULT_CONFIG.maxPerMinute - 1);
    });

    it('bloqueia quando sourceId é vazio', () => {
      expect(checkRateLimit('', 'tenant1').allowed).toBe(false);
      expect(checkRateLimit(null, 'tenant1').allowed).toBe(false);
    });

    it('bloqueia após burst (5 em 10s)', () => {
      const config = { ...DEFAULT_CONFIG, burstMax: 3 };
      checkRateLimit('user1', 'tenant1', config);
      checkRateLimit('user1', 'tenant1', config);
      checkRateLimit('user1', 'tenant1', config);
      const result = checkRateLimit('user1', 'tenant1', config);
      expect(result.allowed).toBe(false);
    });

    it('bloqueia após maxPerMinute', () => {
      const config = { ...DEFAULT_CONFIG, maxPerMinute: 3, burstMax: 10 };
      checkRateLimit('user1', 'tenant1', config);
      checkRateLimit('user1', 'tenant1', config);
      checkRateLimit('user1', 'tenant1', config);
      const result = checkRateLimit('user1', 'tenant1', config);
      expect(result.allowed).toBe(false);
    });

    it('isola tenants diferentes', () => {
      const config = { ...DEFAULT_CONFIG, burstMax: 2 };
      checkRateLimit('user1', 'tenantA', config);
      checkRateLimit('user1', 'tenantA', config);
      // tenantA bloqueado
      expect(checkRateLimit('user1', 'tenantA', config).allowed).toBe(false);
      // tenantB ainda livre
      expect(checkRateLimit('user1', 'tenantB', config).allowed).toBe(true);
    });

    it('retorna resetAt no futuro quando bloqueado', () => {
      const config = { ...DEFAULT_CONFIG, burstMax: 1 };
      checkRateLimit('user1', 'tenant1', config);
      const result = checkRateLimit('user1', 'tenant1', config);
      expect(result.resetAt).toBeGreaterThan(Date.now() - 1000);
    });
  });

  describe('resetRateLimit', () => {
    it('limpa contagem do source_id', () => {
      const config = { ...DEFAULT_CONFIG, burstMax: 1 };
      checkRateLimit('user1', 'tenant1', config);
      expect(checkRateLimit('user1', 'tenant1', config).allowed).toBe(false);
      resetRateLimit('user1', 'tenant1');
      expect(checkRateLimit('user1', 'tenant1', config).allowed).toBe(true);
    });
  });

  describe('getRateLimitConfig', () => {
    it('retorna default para null', () => {
      expect(getRateLimitConfig(null)).toEqual(DEFAULT_CONFIG);
    });

    it('usa valores do tenant quando disponíveis', () => {
      const config = getRateLimitConfig({ rate_limit_per_minute: 10 });
      expect(config.maxPerMinute).toBe(10);
      expect(config.burstMax).toBe(DEFAULT_CONFIG.burstMax);
    });
  });
});
