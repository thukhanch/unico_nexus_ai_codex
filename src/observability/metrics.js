/**
 * NODE: Métricas de Performance
 * CAMADA: Observabilidade
 *
 * Coleta métricas de latência e contadores por tenant.
 * Expõe em formato Prometheus-compatible via getMetrics().
 *
 * USO:
 *   const metrics = require('./metrics');
 *   const end = metrics.startTimer('llm_request', { tenant_id: 'abc' });
 *   // ... operação ...
 *   end(); // registra duração
 *
 *   metrics.increment('messages_received', { tenant_id: 'abc', channel: 'whatsapp' });
 *   metrics.getMetrics(); // → string text/plain para /metrics endpoint
 */

'use strict';

// In-memory storage (reset on restart — para persistence use Prometheus/Datadog push)
const histograms = new Map();
const counters = new Map();

/**
 * Gera chave de métrica com labels.
 */
function metricKey(name, labels) {
  if (!labels || Object.keys(labels).length === 0) return name;
  const sorted = Object.entries(labels).sort(([a], [b]) => a.localeCompare(b));
  const labelStr = sorted.map(([k, v]) => `${k}="${v}"`).join(',');
  return `${name}{${labelStr}}`;
}

/**
 * Inicia timer para medir duração de operação.
 * @param {string} name - Nome da métrica (ex: 'llm_request_duration_seconds')
 * @param {object} [labels] - Labels (tenant_id, model, etc.)
 * @returns {Function} - Chamar para registrar a duração
 */
function startTimer(name, labels = {}) {
  const start = process.hrtime.bigint();
  return () => {
    const elapsed = Number(process.hrtime.bigint() - start) / 1e9; // seconds
    const key = metricKey(name, labels);
    if (!histograms.has(key)) {
      histograms.set(key, { name, labels, values: [] });
    }
    const hist = histograms.get(key);
    hist.values.push(elapsed);
    // Keep only last 1000 observations to prevent memory leak
    if (hist.values.length > 1000) {
      hist.values = hist.values.slice(-1000);
    }
    return elapsed;
  };
}

/**
 * Incrementa contador.
 * @param {string} name
 * @param {object} [labels]
 * @param {number} [value=1]
 */
function increment(name, labels = {}, value = 1) {
  const key = metricKey(name, labels);
  counters.set(key, (counters.get(key) || 0) + value);
}

/**
 * Retorna valor de um contador.
 */
function getCounter(name, labels = {}) {
  const key = metricKey(name, labels);
  return counters.get(key) || 0;
}

/**
 * Retorna estatísticas de um histogram.
 */
function getHistogram(name, labels = {}) {
  const key = metricKey(name, labels);
  const hist = histograms.get(key);
  if (!hist || hist.values.length === 0) return null;

  const sorted = [...hist.values].sort((a, b) => a - b);
  const len = sorted.length;

  return {
    count: len,
    sum: sorted.reduce((a, b) => a + b, 0),
    avg: sorted.reduce((a, b) => a + b, 0) / len,
    p50: sorted[Math.floor(len * 0.5)],
    p95: sorted[Math.floor(len * 0.95)],
    p99: sorted[Math.floor(len * 0.99)],
    max: sorted[len - 1],
  };
}

/**
 * Retorna todas as métricas em formato Prometheus text.
 * @returns {string}
 */
function getMetrics() {
  const lines = [];

  // Counters
  for (const [key, value] of counters.entries()) {
    lines.push(`${key} ${value}`);
  }

  // Histograms (summary style)
  for (const [key, hist] of histograms.entries()) {
    if (hist.values.length === 0) continue;
    const stats = getHistogram(hist.name, hist.labels);
    lines.push(`${key}_count ${stats.count}`);
    lines.push(`${key}_sum ${stats.sum.toFixed(4)}`);
    lines.push(`${key}_p95 ${stats.p95.toFixed(4)}`);
  }

  return lines.join('\n');
}

/**
 * Reset todas as métricas (para testes).
 */
function reset() {
  histograms.clear();
  counters.clear();
}

module.exports = {
  startTimer,
  increment,
  getCounter,
  getHistogram,
  getMetrics,
  reset,
  metricKey,
};
