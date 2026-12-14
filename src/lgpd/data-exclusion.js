/**
 * NODE: Exclusão de Dados LGPD
 * CAMADA: LGPD
 * O QUE FAZ: Gera queries de exclusão e relatório do que foi removido
 * ENTRADA: sourceId, tenantId
 * SAÍDA: array de queries SQL | relatório de exclusão
 *
 * EDGE CASES:
 *   - sourceId vazio → erro
 *   - tenantId vazio → erro
 *   - Tabela sem dados do paciente → query retorna 0 rows (ok)
 *
 * LGPD Art. 18: Audit trail da exclusão é persistido em audit_log.
 * Todas as queries executam em transaction atômica (H8).
 */

const TABLES_WITH_PATIENT_DATA = Object.freeze([
  'messages',
  'conversation_history',
  'conversations',
  'appointments',
  'users',
]);

// consent_records EXCLUÍDO da exclusão — LGPD exige manter evidência de consentimento
const TABLES_AUDIT_PRESERVED = ['consent_records'];

// Frozen allowlist for runtime validation (prevents SQL injection via table name)
const ALLOWED_TABLES = Object.freeze([...TABLES_WITH_PATIENT_DATA, ...TABLES_AUDIT_PRESERVED]);

/**
 * Gera array de queries SQL para deletar dados do paciente,
 * envolvidas em uma transaction atômica com audit trail.
 * @param {string} sourceId
 * @param {string} tenantId
 * @param {object} [opts] - Opções extras
 * @param {string} [opts.requestedBy] - Quem solicitou (source_id ou "dpo")
 * @param {string} [opts.reason] - Motivo da exclusão
 * @returns {{ queries: { table: string, query: string, params: string[] }[], auditQuery: { query: string, params: any[] }, transactionWrapped: boolean }}
 */
function buildExclusionQueries(sourceId, tenantId, opts = {}) {
  if (!sourceId || !tenantId) {
    throw new Error('sourceId e tenantId são obrigatórios para exclusão');
  }

  const deleteQueries = TABLES_WITH_PATIENT_DATA.map((table) => {
    // Runtime allowlist validation — defense in depth against SQL injection
    if (!ALLOWED_TABLES.includes(table)) {
      throw new Error(`Tabela "${table}" não está na allowlist de exclusão`);
    }
    return {
      table,
      query: `DELETE FROM ${table} WHERE source_id = $1 AND tenant_id = $2`,
      params: [sourceId, tenantId],
    };
  });

  // Audit trail: registrar a solicitação de exclusão ANTES de executar
  const auditQuery = {
    query: `INSERT INTO audit_log (tenant_id, action, entity_type, entity_id, details, created_at)
            VALUES ($1, 'data_exclusion', 'patient', $2, $3, NOW())`,
    params: [
      tenantId,
      sourceId,
      JSON.stringify({
        tables: TABLES_WITH_PATIENT_DATA,
        requested_by: opts.requestedBy || sourceId,
        reason: opts.reason || 'LGPD Art. 18 - direito de exclusão',
        requested_at: new Date().toISOString(),
      }),
    ],
  };

  return {
    queries: deleteQueries,
    auditQuery,
    transactionWrapped: true,
  };
}

/**
 * Gera o SQL completo para execução atômica (BEGIN/COMMIT).
 * Use quando não tem acesso a um client com transaction nativo.
 * @param {string} sourceId
 * @param {string} tenantId
 * @param {object} [opts]
 * @returns {string} SQL completo com placeholders
 */
function buildExclusionTransaction(sourceId, tenantId, opts = {}) {
  if (!sourceId || !tenantId) {
    throw new Error('sourceId e tenantId são obrigatórios para exclusão');
  }

  const { queries, auditQuery } = buildExclusionQueries(sourceId, tenantId, opts);

  const lines = ['BEGIN;', '', '-- Audit trail (persiste antes da exclusão)'];
  lines.push(`${auditQuery.query};`);
  lines.push('');
  lines.push('-- Exclusão de dados do paciente');
  for (const q of queries) {
    lines.push(`-- ${q.table}`);
    lines.push(`${q.query};`);
  }
  lines.push('');
  lines.push('COMMIT;');

  return lines.join('\n');
}

/**
 * Monta relatório de exclusão para auditoria.
 * @param {string} sourceId
 * @param {string} tenantId
 * @param {{ table: string, rowsDeleted: number }[]} results
 * @returns {object}
 */
function buildExclusionReport(sourceId, tenantId, results) {
  const totalDeleted = results.reduce((sum, r) => sum + r.rowsDeleted, 0);

  return {
    source_id: sourceId,
    tenant_id: tenantId,
    executed_at: new Date().toISOString(),
    tables_affected: results.filter((r) => r.rowsDeleted > 0).map((r) => r.table),
    total_rows_deleted: totalDeleted,
    details: results,
  };
}

module.exports = {
  buildExclusionQueries,
  buildExclusionTransaction,
  buildExclusionReport,
  TABLES_WITH_PATIENT_DATA,
  TABLES_AUDIT_PRESERVED,
  ALLOWED_TABLES,
};
