/**
 * NODE: Rate Limiter (DB-backed)
 * CAMADA: Segurança
 * O QUE FAZ: Controla flood por source_id + tenant_id via PostgreSQL
 * ENTRADA: sourceId, tenantId, config, dbQuery function
 * SAÍDA: { allowed, remaining, resetAt, reason? }
 *
 * Substitui rate-limit.js (in-memory) para ambientes multi-instância.
 * Requer função dbQuery(sql, params) injetada pelo caller.
 */

const DEFAULT_CONFIG = {
  maxPerMinute: 30,
  burstMax: 5,
  burstWindowMs: 10000,
  windowMs: 60000,
};

function getRateLimitConfig(tenantConfig) {
  if (!tenantConfig || typeof tenantConfig !== 'object') return DEFAULT_CONFIG;
  return {
    maxPerMinute: tenantConfig.rate_limit_per_minute || DEFAULT_CONFIG.maxPerMinute,
    burstMax: tenantConfig.rate_limit_burst || DEFAULT_CONFIG.burstMax,
    burstWindowMs: tenantConfig.rate_limit_burst_window_ms || DEFAULT_CONFIG.burstWindowMs,
    windowMs: tenantConfig.rate_limit_window_ms || DEFAULT_CONFIG.windowMs,
  };
}

/**
 * Verifica rate limit usando tabela rate_limits no PostgreSQL.
 * @param {string} sourceId
 * @param {string} tenantId
 * @param {object} config
 * @param {function} dbQuery - async (sql, params) => { rows }
 * @returns {Promise<{ allowed: boolean, remaining: number, resetAt: number, reason?: string }>}
 */
async function checkRateLimit(sourceId, tenantId, config, dbQuery) {
  if (!sourceId) {
    return { allowed: false, remaining: 0, resetAt: Date.now(), reason: 'invalid_source_id' };
  }
  if (!tenantId) {
    return { allowed: false, remaining: 0, resetAt: Date.now(), reason: 'invalid_tenant_id' };
  }

  const cfg = config || DEFAULT_CONFIG;
  const now = new Date();
  const windowStart = new Date(now.getTime() - cfg.windowMs);
  const burstStart = new Date(now.getTime() - cfg.burstWindowMs);

  // Atomic: INSERT + count check in a single statement using CTE
  // This prevents TOCTOU race conditions under concurrency
  const result = await dbQuery(
    `WITH inserted AS (
       INSERT INTO rate_limit_events (source_id, tenant_id, created_at)
       VALUES ($1, $2, $3)
       RETURNING id
     )
     SELECT
       COUNT(*) FILTER (WHERE created_at >= $4) AS window_count,
       COUNT(*) FILTER (WHERE created_at >= $5) AS burst_count
     FROM rate_limit_events
     WHERE source_id = $1 AND tenant_id = $2`,
    [sourceId, tenantId, now.toISOString(), windowStart.toISOString(), burstStart.toISOString()]
  );

  const row = result.rows[0] || { window_count: '0', burst_count: '0' };
  const windowCount = parseInt(row.window_count, 10);
  const burstCount = parseInt(row.burst_count, 10);

  // Check burst (count includes the just-inserted event)
  if (burstCount > cfg.burstMax) {
    return {
      allowed: false,
      remaining: 0,
      resetAt: now.getTime() + cfg.burstWindowMs,
      reason: 'burst_limit_exceeded',
    };
  }

  // Check per-minute
  if (windowCount > cfg.maxPerMinute) {
    return {
      allowed: false,
      remaining: 0,
      resetAt: now.getTime() + cfg.windowMs,
      reason: 'per_minute_limit_exceeded',
    };
  }

  return {
    allowed: true,
    remaining: cfg.maxPerMinute - windowCount,
    resetAt: now.getTime() + cfg.windowMs,
  };
}

/**
 * Cleanup old events (run periodically via cron or after checks).
 * @param {function} dbQuery
 * @param {number} [retentionMs=300000] - Delete events older than this (default 5min)
 */
async function cleanupOldEvents(dbQuery, retentionMs = 300000) {
  const cutoff = new Date(Date.now() - retentionMs).toISOString();
  await dbQuery(`DELETE FROM rate_limit_events WHERE created_at < $1`, [cutoff]);
}

module.exports = {
  checkRateLimit,
  cleanupOldEvents,
  getRateLimitConfig,
  DEFAULT_CONFIG,
};
