const { encrypt, decrypt, isEncrypted, deriveKey } = require('./field-encryption');

const TEST_SECRET = 'test-secret-key-minimum-16-chars';

describe('field-encryption', () => {
  describe('encrypt + decrypt', () => {
    it('criptografa e decifra corretamente', () => {
      const plaintext = '+5511999887766';
      const encrypted = encrypt(plaintext, TEST_SECRET);
      expect(encrypted).not.toBe(plaintext);
      expect(decrypt(encrypted, TEST_SECRET)).toBe(plaintext);
    });

    it('criptografa mensagem longa', () => {
      const plaintext = 'Olá doutor, estou com dor de cabeça há 3 dias e febre de 38.5°C';
      const encrypted = encrypt(plaintext, TEST_SECRET);
      expect(decrypt(encrypted, TEST_SECRET)).toBe(plaintext);
    });

    it('criptografa caracteres especiais e emojis', () => {
      const plaintext = 'Dra. María — consulta às 14h 🏥';
      const encrypted = encrypt(plaintext, TEST_SECRET);
      expect(decrypt(encrypted, TEST_SECRET)).toBe(plaintext);
    });

    it('gera ciphertexts diferentes para mesmo plaintext (IV aleatório)', () => {
      const plaintext = 'teste';
      const enc1 = encrypt(plaintext, TEST_SECRET);
      const enc2 = encrypt(plaintext, TEST_SECRET);
      expect(enc1).not.toBe(enc2);
      expect(decrypt(enc1, TEST_SECRET)).toBe(plaintext);
      expect(decrypt(enc2, TEST_SECRET)).toBe(plaintext);
    });

    it('retorna null/undefined sem alterar', () => {
      expect(encrypt(null, TEST_SECRET)).toBeNull();
      expect(encrypt(undefined, TEST_SECRET)).toBeUndefined();
      expect(encrypt('', TEST_SECRET)).toBe('');
    });

    it('decrypt retorna ciphertext original se chave errada', () => {
      const encrypted = encrypt('segredo', TEST_SECRET);
      const result = decrypt(encrypted, 'chave-errada-mas-com-16-chars');
      // Com chave errada, GCM falha na autenticação — retorna ciphertext
      expect(result).toBe(encrypted);
    });

    it('decrypt retorna valor não-criptografado sem alterar', () => {
      expect(decrypt('texto normal', TEST_SECRET)).toBe('texto normal');
      expect(decrypt('+5511999887766', TEST_SECRET)).toBe('+5511999887766');
    });
  });

  describe('isEncrypted', () => {
    it('detecta valor criptografado', () => {
      const encrypted = encrypt('teste', TEST_SECRET);
      expect(isEncrypted(encrypted)).toBe(true);
    });

    it('rejeita texto normal', () => {
      expect(isEncrypted('texto normal')).toBe(false);
      expect(isEncrypted('+5511999887766')).toBe(false);
    });

    it('rejeita null/undefined/empty', () => {
      expect(isEncrypted(null)).toBe(false);
      expect(isEncrypted(undefined)).toBe(false);
      expect(isEncrypted('')).toBe(false);
    });
  });

  describe('deriveKey', () => {
    it('gera buffer de 32 bytes', () => {
      const key = deriveKey(TEST_SECRET);
      expect(key).toBeInstanceOf(Buffer);
      expect(key.length).toBe(32);
    });

    it('é determinístico', () => {
      const k1 = deriveKey(TEST_SECRET);
      const k2 = deriveKey(TEST_SECRET);
      expect(k1.equals(k2)).toBe(true);
    });

    it('rejeita secret curto', () => {
      expect(() => deriveKey('short')).toThrow();
    });

    it('rejeita secret vazio', () => {
      expect(() => deriveKey('')).toThrow();
    });

    it('rejeita null', () => {
      expect(() => deriveKey(null)).toThrow();
    });
  });
});
