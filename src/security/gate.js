/**
 * NODE: Security Gate
 * CAMADA: Segurança (entre Normalize Input e Rate Limit Query)
 * O QUE FAZ: Barreira de segurança inline — detecta prompt injection e sanitiza input antes de seguir no workflow
 * ENTRADA: { text: string, source_id: string, tenant_id: string }
 * SAÍDA: { text: string, blocked: boolean, reason?: string, sanitized: boolean }
 *
 * USO NO N8N:
 *   - Code Node entre "Normalize Input" e "Rate Limit Query"
 *   - Se blocked=true, redirecionar para resposta de bloqueio
 *   - Se blocked=false, seguir com text sanitizado
 *
 * REGRAS:
 *   - Prompt injection detectado → bloqueia com reason
 *   - Input vazio/null → bloqueia com reason "empty_input"
 *   - Input > 4000 chars → trunca e sinaliza
 *   - Sempre sanitiza (HTML, scripts, null bytes)
 */

const { sanitizeText, detectPromptInjection } = require('./sanitize');

const MAX_INPUT_LENGTH = 4000;

const BLOCK_RESPONSE =
  'Desculpe, não consigo processar essa mensagem. Posso ajudar com agendamentos, informações sobre horários ou tirar dúvidas sobre nossos serviços.';

/**
 * Persiste tentativa de injection bloqueada em moderation_log.
 * @param {object} meta - { source_id, tenant_id, patterns, field, timestamp }
 * @param {string} text - Texto original (truncado a 500 chars)
 * @param {function} [dbQuery] - async (sql, params) => result. Se não fornecido, skip.
 */
async function logBlockedInjection(meta, text, dbQuery) {
  if (!dbQuery) return;
  try {
    await dbQuery(
      `INSERT INTO moderation_log (tenant_id, chat_id, message_text, category, confidence, blocked, action_taken, created_at)
       VALUES ($1, $2, $3, 'prompt_injection', 0.95, true, 'block', $4)`,
      [meta.tenant_id, meta.source_id, String(text).slice(0, 500), meta.timestamp],
    );
  } catch {
    // Non-critical: don't break the flow if logging fails
  }
}

/**
 * Executa o security gate sobre o input do usuário.
 * @param {object} input
 * @param {string} input.text - Texto do usuário
 * @param {string} input.source_id - ID do remetente
 * @param {string} input.tenant_id - ID do tenant
 * @returns {{ text: string, blocked: boolean, reason?: string, sanitized: boolean, blockResponse?: string }}
 */
function securityGate(input) {
  const { text, source_id, tenant_id } = input || {};

  // Input vazio
  if (!text || String(text).trim().length === 0) {
    return {
      text: '',
      blocked: true,
      reason: 'empty_input',
      sanitized: false,
      blockResponse: BLOCK_RESPONSE,
    };
  }

  let processed = String(text);

  // Truncar se exceder limite
  let truncated = false;
  if (processed.length > MAX_INPUT_LENGTH) {
    processed = processed.slice(0, MAX_INPUT_LENGTH);
    truncated = true;
  }

  // Multi-field detection: check all user-controlled fields
  const fieldsToCheck = [processed];
  if (input.nome) fieldsToCheck.push(String(input.nome));
  if (input.observacao) fieldsToCheck.push(String(input.observacao));

  for (const field of fieldsToCheck) {
    const injection = detectPromptInjection(field);
    if (injection.detected) {
      return {
        text: sanitizeText(processed),
        blocked: true,
        reason: `prompt_injection:${injection.patterns[0]}`,
        sanitized: true,
        blockResponse: BLOCK_RESPONSE,
        meta: {
          source_id,
          tenant_id,
          patterns: injection.patterns,
          field: field === processed ? 'text' : 'metadata',
          timestamp: new Date().toISOString(),
        },
      };
    }
  }

  // Sanitizar após detecção
  processed = sanitizeText(processed);

  return {
    text: processed,
    blocked: false,
    sanitized: true,
    truncated,
  };
}

/**
 * Versão inline para Code Node do n8n.
 * Cola direto no Code Node — recebe $input.all() e retorna items.
 *
 * @example
 * // No Code Node do n8n:
 * const { securityGateN8n } = require('./security/gate');
 * return securityGateN8n($input.all());
 */
function securityGateN8n(items) {
  return items.map((item) => {
    const data = item.json || item;
    const result = securityGate({
      text: data.text || data.message || data.body || '',
      source_id: data.source_id || data.from || '',
      tenant_id: data.tenant_id || '',
    });

    return {
      json: {
        ...data,
        text: result.text,
        _security: {
          blocked: result.blocked,
          reason: result.reason || null,
          sanitized: result.sanitized,
          truncated: result.truncated || false,
          blockResponse: result.blockResponse || null,
        },
      },
    };
  });
}

module.exports = {
  securityGate,
  securityGateN8n,
  logBlockedInjection,
  BLOCK_RESPONSE,
  MAX_INPUT_LENGTH,
};
