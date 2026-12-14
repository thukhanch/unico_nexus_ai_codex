/**
 * NODE: Parser de Ações
 * CAMADA: 1 (Sessão + Parser)
 *
 * O QUE FAZ: Analisa resposta do LLM e extrai tags de ação
 * ENTRADA: response (string do LLM)
 * SAÍDA: { action: "agendar"|"cancelar"|"reagendar"|null, data: {...} }
 *
 * TAGS RECONHECIDAS:
 *   [AGENDAR nome=X data=Y hora=Z profissional=W]
 *   [CANCELAR appointment_id=X motivo=Y]
 *   [REAGENDAR appointment_id=X nova_data=Y nova_hora=Z]
 *
 * EDGE CASES:
 *   - Tag malformada → retorna {action: null, error: "..."}
 *   - Múltiplas tags → processa apenas a primeira
 *   - Sem tag → retorna {action: null} (resposta normal)
 *   - Tag dentro de backticks → ignora
 */

// Campos obrigatórios por tipo de ação
const REQUIRED_FIELDS = {
  agendar: ['nome', 'data', 'hora', 'profissional'],
  cancelar: ['appointment_id', 'motivo'],
  reagendar: ['appointment_id', 'nova_data', 'nova_hora'],
};

// Regex para detectar tags (ignora tags dentro de backticks)
// \s* permite tag sem conteúdo como [AGENDAR]
const TAG_REGEX = /(?<!`)\[(AGENDAR|CANCELAR|REAGENDAR)(?:\s+(.*?))?\](?!`)/;

/**
 * Parseia campos key=value de dentro da tag.
 * Suporta valores com espaços (ex: nome=María José)
 * Lógica: split por espaço, mas reagrupa valores que não contêm "="
 */
function parseFields(rawContent) {
  const fields = {};
  const tokens = rawContent.trim().split(/\s+/);

  let currentKey = null;
  let currentValue = [];

  for (const token of tokens) {
    const eqIndex = token.indexOf('=');

    if (eqIndex > 0 && /^[a-z_]+$/.test(token.substring(0, eqIndex))) {
      // Novo campo encontrado — salva o anterior
      if (currentKey) {
        fields[currentKey] = currentValue.join(' ');
      }
      currentKey = token.substring(0, eqIndex);
      currentValue = [token.substring(eqIndex + 1)];
    } else if (currentKey) {
      // Continuação do valor anterior (ex: "María José")
      currentValue.push(token);
    }
  }

  // Salva o último campo
  if (currentKey) {
    fields[currentKey] = currentValue.join(' ');
  }

  return fields;
}

/**
 * Analisa a resposta do LLM e extrai a ação + dados.
 * @param {string} response - Texto completo da resposta do LLM
 * @returns {{ action: string|null, data?: object, error?: string, campos_faltando?: string[] }}
 */
function parseAction(response) {
  if (!response || typeof response !== 'string') {
    return { action: null };
  }

  // Remove conteúdo entre backticks antes de buscar tags
  const cleaned = response.replace(/`[^`]*`/g, '');

  const match = cleaned.match(TAG_REGEX);

  if (!match) {
    return { action: null };
  }

  const actionType = match[1].toLowerCase();
  const rawContent = match[2];

  if (!rawContent || !rawContent.trim()) {
    const required = REQUIRED_FIELDS[actionType] || [];
    return {
      action: null,
      error: 'campos_obrigatorios_faltando',
      campos_faltando: required,
    };
  }

  const fields = parseFields(rawContent);
  const required = REQUIRED_FIELDS[actionType] || [];
  const missing = required.filter((field) => !fields[field]);

  if (missing.length > 0) {
    return {
      action: null,
      error: 'campos_obrigatorios_faltando',
      campos_faltando: missing,
    };
  }

  return {
    action: actionType,
    data: fields,
  };
}

module.exports = { parseAction, parseFields };
