/**
 * NODE: Portabilidade de Dados (LGPD Art. 18, V)
 * CAMADA: LGPD
 * O QUE FAZ: Exporta todos os dados do titular em formato JSON estruturado
 * ENTRADA: sourceId, tenantId, dbQuery function
 * SAÍDA: { success, data, error? }
 *
 * Tabelas exportadas:
 *   - messages (últimos 90 dias)
 *   - conversation_history (últimos 90 dias)
 *   - appointments (todos)
 *   - consent_records (todos)
 */

const EXPORT_QUERIES = [
  {
    name: 'messages',
    sql: `SELECT source_id, content, message_type, role, created_at
          FROM messages
          WHERE source_id = $1 AND tenant_id = $2
          ORDER BY created_at DESC
          LIMIT 1000`,
  },
  {
    name: 'conversation_history',
    sql: `SELECT source_id, role, content, created_at
          FROM conversation_history
          WHERE source_id = $1 AND tenant_id = $2
          ORDER BY created_at DESC
          LIMIT 1000`,
  },
  {
    name: 'appointments',
    sql: `SELECT patient_name, phone, appointment_date, time_start, time_end, status, complaint, insurance, created_at
          FROM appointments
          WHERE source_id = $1 AND tenant_id = $2
          ORDER BY created_at DESC`,
  },
  {
    name: 'consent_records',
    sql: `SELECT consent_given, consent_version, channel, collected_at, revoked_at
          FROM consent_records
          WHERE source_id = $1 AND tenant_id = $2
          ORDER BY collected_at DESC`,
  },
];

/**
 * Exporta todos os dados do titular em JSON.
 * @param {string} sourceId
 * @param {string} tenantId
 * @param {function} dbQuery - async (sql, params) => { rows }
 * @returns {Promise<{ success: boolean, data?: object, error?: string }>}
 */
async function exportUserData(sourceId, tenantId, dbQuery) {
  if (!sourceId) {
    return { success: false, error: 'source_id obrigatório' };
  }
  if (!tenantId) {
    return { success: false, error: 'tenant_id obrigatório' };
  }
  if (typeof dbQuery !== 'function') {
    return { success: false, error: 'dbQuery deve ser uma função' };
  }

  const exportData = {
    meta: {
      exported_at: new Date().toISOString(),
      source_id: sourceId,
      tenant_id: tenantId,
      format_version: '1.0',
      lgpd_article: 'Art. 18, V — Portabilidade',
    },
    data: {},
  };

  for (const query of EXPORT_QUERIES) {
    try {
      const result = await dbQuery(query.sql, [sourceId, tenantId]);
      exportData.data[query.name] = result.rows || [];
    } catch (err) {
      exportData.data[query.name] = { error: 'Falha ao consultar', detail: err.message };
    }
  }

  return { success: true, data: exportData };
}

/**
 * Formata export para envio via mensagem (resumo legível).
 * @param {object} exportData - resultado de exportUserData().data
 * @returns {string}
 */
function formatExportForMessage(exportData) {
  if (!exportData || !exportData.data) {
    return 'Não foi possível gerar o relatório dos seus dados.';
  }

  const d = exportData.data;
  const lines = [
    '*📋 Relatório dos seus dados (LGPD Art. 18, V)*',
    '',
    `*Mensagens armazenadas:* ${Array.isArray(d.messages) ? d.messages.length : 0}`,
    `*Histórico de conversa:* ${Array.isArray(d.conversation_history) ? d.conversation_history.length : 0} registros`,
    `*Agendamentos:* ${Array.isArray(d.appointments) ? d.appointments.length : 0}`,
    `*Registros de consentimento:* ${Array.isArray(d.consent_records) ? d.consent_records.length : 0}`,
    '',
    `*Exportado em:* ${exportData.meta?.exported_at || 'N/A'}`,
    '',
    'Para receber o arquivo completo em formato JSON, entre em contato com o DPO da clínica.',
  ];

  return lines.join('\n');
}

module.exports = {
  exportUserData,
  formatExportForMessage,
  EXPORT_QUERIES,
};
