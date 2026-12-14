/**
 * NODE: Rate Limiter
 * CAMADA: Segurança
 * O QUE FAZ: Controla flood por source_id + tenant_id in-memory
 * ENTRADA: sourceId, tenantId, config
 * SAÍDA: { allowed, remaining, resetAt, reason? }
 *
 * EDGE CASES:
 *   - Primeiro request → sempre permitido
 *   - Janela expirada → reseta contagem
 *   - Burst (5 em 10s) → bloqueia
 *   - sourceId vazio → bloqueia
 */

const DEFAULT_CONFIG = {
  maxPerMinute: 30,
  burstMax: 5,
  burstWindowMs: 10000,
  windowMs: 60000,
};

// Max entries in store to prevent OOM from unique source_id flooding
const MAX_STORE_SIZE = 10000;
const EVICTION_BATCH = 1000;

// In-memory store: { [key]: { count, burstCount, windowStart, burstStart } }
const store = {};
let storeSize = 0;

function getKey(sourceId, tenantId) {
  return `${tenantId}:${sourceId}`;
}

function getRateLimitConfig(tenantConfig) {
  if (!tenantConfig || typeof tenantConfig !== 'object') return DEFAULT_CONFIG;
  return {
    maxPerMinute: tenantConfig.rate_limit_per_minute || DEFAULT_CONFIG.maxPerMinute,
    burstMax: tenantConfig.rate_limit_burst || DEFAULT_CONFIG.burstMax,
    burstWindowMs: tenantConfig.rate_limit_burst_window_ms || DEFAULT_CONFIG.burstWindowMs,
    windowMs: tenantConfig.rate_limit_window_ms || DEFAULT_CONFIG.windowMs,
  };
}

function checkRateLimit(sourceId, tenantId, config = DEFAULT_CONFIG) {
  if (!sourceId) {
    return { allowed: false, remaining: 0, resetAt: Date.now(), reason: 'invalid_source_id' };
  }

  if (!tenantId) {
    return { allowed: false, remaining: 0, resetAt: Date.now(), reason: 'invalid_tenant_id' };
  }

  const key = getKey(sourceId, tenantId);
  const now = Date.now();

  // Evict oldest entries if store is full (LRU-like: evict expired first, then oldest)
  if (!store[key] && storeSize >= MAX_STORE_SIZE) {
    _evictExpired(now, config.windowMs);
    // If still full after evicting expired, remove oldest batch
    if (storeSize >= MAX_STORE_SIZE) {
      _evictOldest();
    }
  }

  if (!store[key]) {
    store[key] = { count: 0, burstCount: 0, windowStart: now, burstStart: now };
    storeSize++;
  }

  const entry = store[key];

  // Reset window if expired
  if (now - entry.windowStart > config.windowMs) {
    entry.count = 0;
    entry.windowStart = now;
  }

  // Reset burst window if expired
  if (now - entry.burstStart > config.burstWindowMs) {
    entry.burstCount = 0;
    entry.burstStart = now;
  }

  // Check burst
  if (entry.burstCount >= config.burstMax) {
    return {
      allowed: false,
      remaining: 0,
      resetAt: entry.burstStart + config.burstWindowMs,
      reason: 'burst_limit_exceeded',
    };
  }

  // Check per-minute
  if (entry.count >= config.maxPerMinute) {
    return {
      allowed: false,
      remaining: 0,
      resetAt: entry.windowStart + config.windowMs,
      reason: 'per_minute_limit_exceeded',
    };
  }

  // Allow
  entry.count++;
  entry.burstCount++;

  return {
    allowed: true,
    remaining: config.maxPerMinute - entry.count,
    resetAt: entry.windowStart + config.windowMs,
  };
}

function resetRateLimit(sourceId, tenantId) {
  const key = getKey(sourceId, tenantId);
  if (store[key]) {
    delete store[key];
    storeSize--;
  }
}

/**
 * Evict entries whose window has expired.
 */
function _evictExpired(now, windowMs) {
  const keys = Object.keys(store);
  for (const k of keys) {
    if (now - store[k].windowStart > windowMs) {
      delete store[k];
      storeSize--;
    }
  }
}

/**
 * Evict oldest entries by windowStart (batch removal).
 */
function _evictOldest() {
  const entries = Object.entries(store)
    .sort((a, b) => a[1].windowStart - b[1].windowStart)
    .slice(0, EVICTION_BATCH);
  for (const [k] of entries) {
    delete store[k];
    storeSize--;
  }
}

// Exposed for testing
function _clearStore() {
  Object.keys(store).forEach(k => delete store[k]);
  storeSize = 0;
}

function _getStoreSize() {
  return storeSize;
}

module.exports = {
  checkRateLimit,
  resetRateLimit,
  getRateLimitConfig,
  DEFAULT_CONFIG,
  MAX_STORE_SIZE,
  _clearStore,
  _getStoreSize,
};
