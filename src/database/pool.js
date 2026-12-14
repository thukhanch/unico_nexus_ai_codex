/**
 * NODE: Database Connection Pool
 * CAMADA: Infraestrutura
 *
 * Pool de conexões PostgreSQL com suporte a Neon serverless.
 * Configura RLS automaticamente (SET app.tenant_id) a cada query.
 *
 * USO em n8n Code nodes:
 *   const { query, withTenant } = require('/app/src/database/pool');
 *   const rows = await withTenant(tenantId, async (client) => {
 *     return client.query('SELECT * FROM messages WHERE source_id = $1', [sourceId]);
 *   });
 *
 * NOTA: Em produção, use DATABASE_URL (endpoint pooler quando disponível).
 *       O pool é criado uma vez e reutilizado entre execuções.
 */

'use strict';

const DATABASE_URL = process.env.DATABASE_URL;

// Pool config otimizada para Neon serverless
const POOL_CONFIG = {
  connectionString: DATABASE_URL,
  max: parseInt(process.env.DB_POOL_SIZE || '10', 10),
  idleTimeoutMillis: parseInt(process.env.DB_IDLE_TIMEOUT || '30000', 10),
  connectionTimeoutMillis: parseInt(process.env.DB_CONNECTION_TIMEOUT || '20000', 10),
  ssl: DATABASE_URL && DATABASE_URL.includes('neon.tech') ? { rejectUnauthorized: true } : undefined,
};

let _pool = null;

/**
 * Retorna pool singleton (lazy init).
 * @returns {import('pg').Pool}
 */
function getPool() {
  if (!_pool) {
    // Require pg dynamically — pode não estar disponível em ambiente de teste
    const { Pool } = require('pg');
    _pool = new Pool(POOL_CONFIG);

    // Log connection errors mas não crash
    _pool.on('error', (err) => {
      console.error('[DB Pool] Unexpected error on idle client:', err.message);
    });
  }
  return _pool;
}

/**
 * Executa query simples (sem RLS tenant isolation).
 * Use para queries admin ou quando tenant não se aplica.
 */
async function query(text, params) {
  const pool = getPool();
  return pool.query(text, params);
}

/**
 * Executa operação com tenant isolation (SET app.tenant_id).
 * Garante que RLS filtra apenas dados do tenant.
 *
 * @param {string} tenantId - UUID do tenant
 * @param {function} fn - async (client) => result
 * @returns {Promise<any>}
 */
async function withTenant(tenantId, fn) {
  if (!tenantId) {
    throw new Error('[DB Pool] tenantId é obrigatório para withTenant');
  }

  const pool = getPool();
  const client = await pool.connect();

  try {
    // Setar tenant para RLS — parameterized para evitar injection
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
    const result = await fn(client);
    return result;
  } finally {
    client.release();
  }
}

/**
 * Fecha o pool (para graceful shutdown).
 */
async function closePool() {
  if (_pool) {
    await _pool.end();
    _pool = null;
  }
}

module.exports = {
  getPool,
  query,
  withTenant,
  closePool,
  POOL_CONFIG,
};
