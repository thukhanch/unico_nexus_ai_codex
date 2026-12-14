/**
 * NODE: API Key Manager
 * CAMADA: Segurança
 * O QUE FAZ: Gera, valida (com hash lookup) e hasheia API keys por tenant
 * ENTRADA: tenantId, key, storedHash
 * SAÍDA: { valid, tenantId } | string (key gerada)
 *
 * EDGE CASES:
 *   - Key sem prefixo → inválida
 *   - Key com tenantId errado → inválida
 *   - Key null → inválida
 *   - Hash não confere → inválida (timing-safe)
 *   - storedHash ausente → inválida
 */

const crypto = require('crypto');

const KEY_PREFIX = 'aum_';
const KEY_LENGTH = 32;
const MAX_KEY_LENGTH = 128;

/**
 * Gera API key com prefixo identificável.
 * Formato: aum_<random-hex>
 * Nota: tenant ID NÃO é mais embutido na key (evita vazamento de info).
 * @param {string} tenantId - usado apenas para validação de input
 * @returns {string}
 */
function generateApiKey(tenantId) {
  if (!tenantId) throw new Error('tenantId obrigatório para gerar API key');
  const random = crypto.randomBytes(KEY_LENGTH).toString('hex');
  return `${KEY_PREFIX}${random}`;
}

/**
 * Valida API key contra hash armazenado usando comparação timing-safe.
 * Suporta grace period: se key não bate com hash atual, tenta previous_hash.
 * @param {string} key - Key fornecida pelo cliente
 * @param {string} storedHash - Hash SHA-256 armazenado no banco
 * @param {string} [previousHash] - Hash anterior (grace period de rotação)
 * @returns {{ valid: boolean, reason?: string, warning?: string }}
 */
function validateApiKey(key, storedHash, previousHash) {
  if (!key || typeof key !== 'string') {
    return { valid: false, reason: 'key_missing' };
  }

  if (key.length > MAX_KEY_LENGTH) {
    return { valid: false, reason: 'key_too_long' };
  }

  if (!key.startsWith(KEY_PREFIX)) {
    return { valid: false, reason: 'invalid_prefix' };
  }

  if (!storedHash || typeof storedHash !== 'string') {
    return { valid: false, reason: 'no_stored_hash' };
  }

  // Hash da key fornecida
  const candidateHash = crypto.createHash('sha256').update(key).digest('hex');

  // Comparação timing-safe contra hash atual
  const hashBuffer = Buffer.from(candidateHash, 'hex');
  const storedBuffer = Buffer.from(storedHash, 'hex');

  if (hashBuffer.length === storedBuffer.length && crypto.timingSafeEqual(hashBuffer, storedBuffer)) {
    return { valid: true };
  }

  // Grace period: tentar previous_hash
  if (previousHash && typeof previousHash === 'string') {
    const prevBuffer = Buffer.from(previousHash, 'hex');
    if (hashBuffer.length === prevBuffer.length && crypto.timingSafeEqual(hashBuffer, prevBuffer)) {
      return { valid: true, warning: 'using_previous_key' };
    }
  }

  return { valid: false, reason: 'invalid_key' };
}

/**
 * Gera nova key e retorna dados para rotação.
 * O caller deve: mover api_key_hash → api_key_previous_hash, salvar novo hash.
 * @param {string} tenantId
 * @returns {{ newKey: string, newHash: string }}
 */
function rotateApiKey(tenantId) {
  const newKey = generateApiKey(tenantId);
  const newHash = hashApiKey(newKey);
  return { newKey, newHash };
}

/**
 * Gera hash SHA-256 da key para armazenamento seguro.
 * @param {string} key
 * @returns {string}
 */
function hashApiKey(key) {
  if (!key || typeof key !== 'string') {
    throw new Error('key obrigatória para gerar hash');
  }
  return crypto.createHash('sha256').update(key).digest('hex');
}

module.exports = { generateApiKey, validateApiKey, hashApiKey, rotateApiKey, KEY_PREFIX, MAX_KEY_LENGTH };
