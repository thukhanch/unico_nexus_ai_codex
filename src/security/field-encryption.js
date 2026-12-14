/**
 * NODE: Criptografia de Campos Sensíveis
 * CAMADA: Segurança
 * O QUE FAZ: Encrypt/decrypt de campos PII no banco (telefone, mensagens)
 * ENTRADA: plaintext + key
 * SAÍDA: ciphertext (formato: iv:authTag:encrypted) ou plaintext decifrado
 *
 * Algoritmo: AES-256-GCM (authenticated encryption)
 * Key: derivada de FIELD_ENCRYPTION_KEY via SHA-256
 */

const crypto = require('crypto');

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 16;
const AUTH_TAG_LENGTH = 16;
const ENCODING = 'hex';
const SEPARATOR = ':';

/**
 * Deriva chave de 256 bits a partir de uma string.
 * @param {string} secret
 * @returns {Buffer}
 */
function deriveKey(secret) {
  if (!secret || typeof secret !== 'string' || secret.length < 16) {
    throw new Error('FIELD_ENCRYPTION_KEY deve ter no mínimo 16 caracteres');
  }
  return crypto.createHash('sha256').update(secret).digest();
}

/**
 * Criptografa um valor.
 * @param {string} plaintext
 * @param {string} secret - chave de criptografia
 * @returns {string} formato: iv:authTag:ciphertext (hex)
 */
function encrypt(plaintext, secret) {
  if (!plaintext || typeof plaintext !== 'string') {
    return plaintext; // null/undefined/empty passam direto
  }

  const key = deriveKey(secret);
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  let encrypted = cipher.update(plaintext, 'utf8', ENCODING);
  encrypted += cipher.final(ENCODING);
  const authTag = cipher.getAuthTag().toString(ENCODING);

  return [iv.toString(ENCODING), authTag, encrypted].join(SEPARATOR);
}

/**
 * Decifra um valor criptografado.
 * @param {string} ciphertext - formato: iv:authTag:encrypted
 * @param {string} secret - chave de criptografia
 * @returns {string} plaintext
 */
function decrypt(ciphertext, secret) {
  if (!ciphertext || typeof ciphertext !== 'string') {
    return ciphertext;
  }

  // Se não tem o formato esperado, retorna como está (dado não criptografado)
  const parts = ciphertext.split(SEPARATOR);
  if (parts.length !== 3) {
    return ciphertext;
  }

  const [ivHex, authTagHex, encrypted] = parts;

  // Validação básica de formato hex
  if (ivHex.length !== IV_LENGTH * 2 || authTagHex.length !== AUTH_TAG_LENGTH * 2) {
    return ciphertext;
  }

  try {
    const key = deriveKey(secret);
    const iv = Buffer.from(ivHex, ENCODING);
    const authTag = Buffer.from(authTagHex, ENCODING);
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);

    let decrypted = decipher.update(encrypted, ENCODING, 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  } catch {
    // Se falhar (chave errada, dado corrompido), retorna como está
    return ciphertext;
  }
}

/**
 * Verifica se um valor está criptografado (formato iv:authTag:data).
 * @param {string} value
 * @returns {boolean}
 */
function isEncrypted(value) {
  if (!value || typeof value !== 'string') return false;
  const parts = value.split(SEPARATOR);
  if (parts.length !== 3) return false;
  return parts[0].length === IV_LENGTH * 2 && parts[1].length === AUTH_TAG_LENGTH * 2;
}

module.exports = {
  encrypt,
  decrypt,
  isEncrypted,
  deriveKey,
};
