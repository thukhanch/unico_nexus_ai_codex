const { generateApiKey, validateApiKey, hashApiKey, KEY_PREFIX } = require('./api-key');

describe('api-key', () => {
  const tenantId = '00000000-0000-0000-0000-000000000001';

  describe('generateApiKey', () => {
    it('gera key com prefixo aum_', () => {
      const key = generateApiKey(tenantId);
      expect(key.startsWith(KEY_PREFIX)).toBe(true);
    });

    it('não embute tenant id na key', () => {
      const key = generateApiKey(tenantId);
      expect(key).not.toContain('00000000_');
    });

    it('gera keys únicas', () => {
      const k1 = generateApiKey(tenantId);
      const k2 = generateApiKey(tenantId);
      expect(k1).not.toBe(k2);
    });

    it('lança erro sem tenantId', () => {
      expect(() => generateApiKey('')).toThrow();
      expect(() => generateApiKey(null)).toThrow();
    });
  });

  describe('validateApiKey', () => {
    it('valida key gerada contra seu hash', () => {
      const key = generateApiKey(tenantId);
      const hash = hashApiKey(key);
      expect(validateApiKey(key, hash).valid).toBe(true);
    });

    it('rejeita key null', () => {
      const result = validateApiKey(null, 'somehash');
      expect(result.valid).toBe(false);
      expect(result.reason).toBe('key_missing');
    });

    it('rejeita key sem prefixo', () => {
      const result = validateApiKey('invalid_key_here', 'somehash');
      expect(result.valid).toBe(false);
      expect(result.reason).toBe('invalid_prefix');
    });

    it('rejeita key com hash errado', () => {
      const key = generateApiKey(tenantId);
      const wrongHash = 'a'.repeat(64);
      const result = validateApiKey(key, wrongHash);
      expect(result.valid).toBe(false);
    });

    it('rejeita quando storedHash ausente', () => {
      const key = generateApiKey(tenantId);
      const result = validateApiKey(key, null);
      expect(result.valid).toBe(false);
      expect(result.reason).toBe('no_stored_hash');
    });
  });

  describe('hashApiKey', () => {
    it('retorna hash hex de 64 chars', () => {
      const hash = hashApiKey('aum_test_abc123');
      expect(hash).toHaveLength(64);
      expect(/^[a-f0-9]+$/.test(hash)).toBe(true);
    });

    it('mesmo input = mesmo hash', () => {
      expect(hashApiKey('key1')).toBe(hashApiKey('key1'));
    });

    it('inputs diferentes = hashes diferentes', () => {
      expect(hashApiKey('key1')).not.toBe(hashApiKey('key2'));
    });

    it('lança erro para null', () => {
      expect(() => hashApiKey(null)).toThrow();
    });
  });
});
