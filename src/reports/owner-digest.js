/**
 * NODE: Relatório do Dono
 * CAMADA: Relatórios
 * O QUE FAZ: Gera resumo diário para o profissional via Telegram
 * ENTRADA: tenantId + estatísticas do dia
 * SAÍDA: mensagem formatada para Telegram
 *
 * EDGE CASES:
 *   - Dia sem atendimentos → mensagem de "dia tranquilo"
 *   - Stats null → retorna resumo vazio seguro
 */

/**
 * Monta digest diário a partir de estatísticas.
 */
function buildDailyDigest(tenantId, stats) {
  const s = stats || {};
  return {
    tenant_id: tenantId,
    date: new Date().toISOString().split('T')[0],
    total_messages: s.total_messages || 0,
    total_appointments: s.total_appointments || 0,
    appointments_confirmed: s.appointments_confirmed || 0,
    appointments_cancelled: s.appointments_cancelled || 0,
    escalations: s.escalations || 0,
    moderation_blocks: s.moderation_blocks || 0,
    avg_response_time_ms: s.avg_response_time_ms || null,
    top_complaints: s.top_complaints || [],
  };
}

/**
 * Formata digest como mensagem Telegram (texto plano com emojis).
 */
function formatTelegramMessage(digest) {
  if (!digest) return '📊 Sem dados para o relatório de hoje.';

  const lines = [
    `📊 *Relatório do dia ${digest.date}*`,
    '',
  ];

  if (digest.total_messages === 0 && digest.total_appointments === 0) {
    lines.push('😌 Dia tranquilo — nenhum atendimento registrado.');
    return lines.join('\n');
  }

  lines.push(`💬 Mensagens recebidas: ${digest.total_messages}`);
  lines.push(`📅 Agendamentos: ${digest.total_appointments}`);

  if (digest.appointments_confirmed > 0) {
    lines.push(`  ✅ Confirmados: ${digest.appointments_confirmed}`);
  }
  if (digest.appointments_cancelled > 0) {
    lines.push(`  ❌ Cancelados: ${digest.appointments_cancelled}`);
  }

  if (digest.escalations > 0) {
    lines.push(`🚨 Escalações: ${digest.escalations}`);
  }

  if (digest.moderation_blocks > 0) {
    lines.push(`🛡️ Bloqueios moderação: ${digest.moderation_blocks}`);
  }

  if (digest.avg_response_time_ms != null) {
    const seconds = (digest.avg_response_time_ms / 1000).toFixed(1);
    lines.push(`⏱️ Tempo médio resposta: ${seconds}s`);
  }

  if (digest.top_complaints && digest.top_complaints.length > 0) {
    lines.push('');
    lines.push('📝 Queixas mais comuns:');
    digest.top_complaints.slice(0, 3).forEach((c, i) => {
      lines.push(`  ${i + 1}. ${c}`);
    });
  }

  return lines.join('\n');
}

/**
 * Gera URL da API Telegram para envio.
 */
function buildTelegramSendUrl(botToken, chatId) {
  // Validate chatId format (numeric, optionally negative for groups)
  if (!/^-?\d{1,20}$/.test(String(chatId))) {
    throw new Error('chatId inválido');
  }
  const url = new URL(`https://api.telegram.org/bot${botToken}/sendMessage`);
  url.searchParams.set('chat_id', String(chatId));
  url.searchParams.set('parse_mode', 'Markdown');
  return url.toString();
}

module.exports = {
  buildDailyDigest,
  formatTelegramMessage,
  buildTelegramSendUrl,
};
