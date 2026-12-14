/**
 * NODE: Health Check
 * CAMADA: Observabilidade
 * O QUE FAZ: Verifica saúde dos componentes do sistema
 * ENTRADA: config com URLs/conexões dos serviços
 * SAÍDA: { status, checks[], timestamp }
 *
 * COMPONENTES VERIFICADOS:
 *   - database → conexão PostgreSQL
 *   - n8n → API respondendo
 *   - tunnel → URL pública acessível
 *
 * EDGE CASES:
 *   - Componente timeout → status degraded
 *   - Todos falhando → status down
 *   - Parcial → status degraded
 */

const STATUS = { healthy: 'healthy', degraded: 'degraded', down: 'down' };

/**
 * Executa um check individual com timeout.
 * @param {string} name
 * @param {Function} fn — async, deve retornar true/false
 * @param {number} timeoutMs
 * @returns {Promise<{name, status, latencyMs, error?}>}
 */
async function runCheck(name, fn, timeoutMs = 5000) {
  const start = Date.now();
  let timer;
  try {
    const result = await Promise.race([
      fn(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), timeoutMs);
        timer.unref();
      }),
    ]);
    clearTimeout(timer);
    return {
      name,
      status: result ? 'pass' : 'fail',
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    clearTimeout(timer);
    return {
      name,
      status: 'fail',
      latencyMs: Date.now() - start,
      error: err.message,
    };
  }
}

/**
 * Verifica conexão com PostgreSQL.
 * @param {Function} queryFn — função que executa query (ex: pool.query)
 * @returns {Promise<boolean>}
 */
async function checkDatabase(queryFn) {
  const result = await queryFn('SELECT 1 AS ok');
  return !!(result && result.rows && result.rows[0] && result.rows[0].ok === 1);
}

/**
 * Verifica se n8n está respondendo.
 * @param {string} baseUrl — ex: http://localhost:5678
 * @param {Function} fetchFn — fetch ou equivalente
 * @returns {Promise<boolean>}
 */
async function checkN8n(baseUrl, fetchFn) {
  const res = await fetchFn(`${baseUrl}/healthz`);
  return res.ok || res.status === 200;
}

/**
 * Verifica se tunnel está acessível.
 * @param {string} tunnelUrl
 * @param {Function} fetchFn
 * @returns {Promise<boolean>}
 */
async function checkTunnel(tunnelUrl, fetchFn) {
  const res = await fetchFn(tunnelUrl, { method: 'HEAD' });
  return res.ok || res.status < 500;
}

/**
 * Verifica conexão com Redis.
 * @param {Function} pingFn — função que executa PING (ex: redisClient.ping)
 * @returns {Promise<boolean>}
 */
async function checkRedis(pingFn) {
  const result = await pingFn();
  return result === 'PONG' || result === true;
}

/**
 * Verifica se Evolution API está respondendo.
 * @param {string} baseUrl — ex: http://localhost:8080
 * @param {Function} fetchFn
 * @returns {Promise<boolean>}
 */
async function checkEvolution(baseUrl, fetchFn) {
  const res = await fetchFn(`${baseUrl}/`);
  return res.ok || res.status === 200;
}

/**
 * Executa todos os health checks e retorna status agregado.
 * @param {Array<{name: string, fn: Function}>} checks
 * @param {number} timeoutMs
 * @returns {Promise<{status, checks[], timestamp}>}
 */
async function runAllChecks(checks, timeoutMs = 5000) {
  const results = await Promise.all(checks.map((c) => runCheck(c.name, c.fn, timeoutMs)));

  const failed = results.filter((r) => r.status === 'fail').length;
  let status;

  if (failed === 0) {
    status = STATUS.healthy;
  } else if (failed === results.length) {
    status = STATUS.down;
  } else {
    status = STATUS.degraded;
  }

  return {
    status,
    checks: results,
    timestamp: new Date().toISOString(),
  };
}

module.exports = {
  runCheck,
  runAllChecks,
  checkDatabase,
  checkN8n,
  checkTunnel,
  checkRedis,
  checkEvolution,
  STATUS,
};
