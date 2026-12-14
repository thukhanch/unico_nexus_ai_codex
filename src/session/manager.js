/**
 * NODE: Gerenciamento de Sessão
 * CAMADA: 1 (Sessão + Parser)
 *
 * O QUE FAZ: Cria, busca e valida sessões de conversa
 * ENTRADA: source_id (string), tenant_id (string)
 * SAÍDA: session object { id, source_id, tenant_id, created_at, last_activity }
 *
 * REGRAS:
 *   - Sessão expira após 30 minutos sem atividade
 *   - Chave de busca: tenant_id:source_id (isolamento multi-tenant)
 *   - ID gerado com crypto.randomUUID()
 */

const crypto = require('crypto');

// Timeout de sessão em milissegundos (30 minutos)
const SESSION_TIMEOUT_MS = 30 * 60 * 1000;

// source_id max length (prevent injection via oversized keys)
const MAX_SOURCE_ID_LENGTH = 128;

// Allowed source_id format: alphanumeric, +, -, _, :, @ (covers E.164, Telegram IDs, emails)
const SOURCE_ID_PATTERN = /^[a-zA-Z0-9+\-_:@.]{1,128}$/;

/**
 * Valida formato do source_id para prevenir session fixation e injection.
 * @param {string} sourceId
 * @returns {boolean}
 */
function isValidSourceId(sourceId) {
  if (!sourceId || typeof sourceId !== 'string') return false;
  if (sourceId.length > MAX_SOURCE_ID_LENGTH) return false;
  return SOURCE_ID_PATTERN.test(sourceId);
}

/**
 * Cria uma nova sessão para o paciente.
 * @param {string} sourceId - Identificador único do paciente no canal
 * @param {string} tenantId - ID do tenant (profissional)
 * @returns {{ id: string, source_id: string, tenant_id: string, created_at: string, last_activity: string }}
 */
function createSession(sourceId, tenantId) {
  if (!isValidSourceId(sourceId)) {
    throw new Error(`Invalid source_id format: ${String(sourceId).slice(0, 20)}`);
  }
  if (!tenantId || typeof tenantId !== 'string') {
    throw new Error('tenant_id is required');
  }
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    source_id: sourceId,
    tenant_id: tenantId,
    created_at: now,
    last_activity: now,
  };
}

/**
 * Busca sessão existente pelo source_id e tenant_id.
 * @param {object} sessions - Mapa de sessões ativas (chave: tenant_id:source_id)
 * @param {string} sourceId - Identificador do paciente
 * @param {string} tenantId - ID do tenant
 * @returns {object|null} Sessão encontrada ou null
 */
function getSession(sessions, sourceId, tenantId) {
  if (!isValidSourceId(sourceId)) return null;
  if (!tenantId || typeof tenantId !== 'string') return null;

  // Auto-evict if store is over capacity
  if (Object.keys(sessions).length > MAX_SESSIONS) {
    evictExpiredSessions(sessions);
  }

  const key = `${tenantId}:${sourceId}`;
  return sessions[key] || null;
}

/**
 * Verifica se a sessão expirou (mais de 30 min sem atividade).
 * @param {object} session - Objeto de sessão
 * @returns {boolean} true se expirou
 */
function isSessionExpired(session) {
  const lastActivity = new Date(session.last_activity).getTime();
  const elapsed = Date.now() - lastActivity;
  return elapsed >= SESSION_TIMEOUT_MS;
}

// Max sessions in memory to prevent OOM
const MAX_SESSIONS = 5000;

/**
 * Evicts expired sessions from the store. If still over MAX_SESSIONS,
 * removes oldest by last_activity.
 * @param {object} sessions - Mapa de sessões ativas
 * @returns {number} Number of sessions evicted
 */
function evictExpiredSessions(sessions) {
  let evicted = 0;

  // First pass: remove expired
  for (const key of Object.keys(sessions)) {
    if (isSessionExpired(sessions[key])) {
      delete sessions[key];
      evicted++;
    }
  }

  // Second pass: if still over limit, remove oldest
  const keys = Object.keys(sessions);
  if (keys.length > MAX_SESSIONS) {
    const sorted = keys.sort((a, b) =>
      new Date(sessions[a].last_activity).getTime() - new Date(sessions[b].last_activity).getTime()
    );
    const toRemove = sorted.slice(0, keys.length - MAX_SESSIONS);
    for (const key of toRemove) {
      delete sessions[key];
      evicted++;
    }
  }

  return evicted;
}

module.exports = { createSession, getSession, isSessionExpired, isValidSourceId, evictExpiredSessions, SESSION_TIMEOUT_MS, SOURCE_ID_PATTERN, MAX_SESSIONS };
