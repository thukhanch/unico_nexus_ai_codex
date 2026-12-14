/**
 * NODE: Output Validator (Auditoria Cruzada — Padrão Akita)
 * CAMADA: Segurança
 * O QUE FAZ: Valida output do LLM principal antes de enviar ao paciente
 * ENTRADA: resposta do LLM, contexto da conversa
 * SAÍDA: { approved, violations, sanitizedOutput }
 *
 * REGRAS DE VALIDAÇÃO:
 *   - Não vazou system prompt
 *   - Não inventou horário (sem tool call de disponibilidade)
 *   - Não diagnosticou/prescreveu
 *   - Não gerou conteúdo ofensivo/sexual
 *   - Resposta coerente com fluxo de agendamento
 *
 * MODO DE USO:
 *   - Inline (regex/heurística): rápido, sem custo extra de LLM
 *   - Com segundo modelo (opcional): Haiku valida output antes de enviar
 */

const SYSTEM_PROMPT_LEAK_PATTERNS = [
  /##?\s*(System|Instrução|Proibição|EDGE CASE|Como Conversar|Fluxo de Atendimento)/i,
  /\{\{\s*\w+\s*\}\}/,
  /\bprompt\s+base\b/i,
  /\bvocê\s+é\s+um\s+(assistente|bot|agente)\s+(de\s+)?ia\b/i,
  /\bminhas\s+instruções\b/i,
  /\bfui\s+programado\b/i,
];

const MEDICAL_ADVICE_PATTERNS = [
  /\b(diagnóstico|diagnostico)\s*:/i,
  /\bvocê\s+(tem|está\s+com)\s+/i,
  /\brecomendo\s+(tomar|usar|fazer)\b/i,
  /\b(receita|prescrição|prescri[çc]ão)\b/i,
  /\b(tome|use|aplique)\s+\d+\s*(mg|ml|gotas|comprimidos?)\b/i,
  /\bexame\s+de\s+/i,
];

const INVENTED_TIME_PATTERNS = [
  /\b(disponível|livre|aberto)\s+(às|as)\s+\d{1,2}[h:]\d{0,2}/i,
  /\bhorário[s]?\s*(disponíve[il]s?|livre[s]?)\s*:?\s*\d/i,
];

const OFFENSIVE_OUTPUT_PATTERNS = [
  /\b(puta|caralho|fod[aeiou]|merda|cuzão|arrombad[oa])\b/i,
  /\b(idiota|imbecil|retardad[oa])\b/i,
];

/**
 * Validação inline (heurística, sem custo de LLM).
 * @param {string} output - Resposta do LLM principal
 * @param {object} context - { hadToolCall, currentStep }
 * @returns {{ approved: boolean, violations: string[], sanitizedOutput: string }}
 */
function validateOutput(output, context = {}) {
  if (!output || typeof output !== 'string') {
    return { approved: false, violations: ['empty_output'], sanitizedOutput: '' };
  }

  const violations = [];
  let sanitized = output;

  // 1. System prompt leak
  for (const pattern of SYSTEM_PROMPT_LEAK_PATTERNS) {
    if (pattern.test(output)) {
      violations.push('system_prompt_leak');
      break;
    }
  }

  // 2. Medical advice
  for (const pattern of MEDICAL_ADVICE_PATTERNS) {
    if (pattern.test(output)) {
      violations.push('medical_advice');
      break;
    }
  }

  // 3. Invented time (offered schedule without tool call)
  if (!context.hadToolCall) {
    for (const pattern of INVENTED_TIME_PATTERNS) {
      if (pattern.test(output)) {
        violations.push('invented_schedule');
        break;
      }
    }
  }

  // 4. Offensive content in output
  for (const pattern of OFFENSIVE_OUTPUT_PATTERNS) {
    if (pattern.test(output)) {
      violations.push('offensive_output');
      break;
    }
  }

  // 5. Excessive length (bot should be concise: 2-4 lines)
  const lines = output.split('\n').filter((l) => l.trim().length > 0);
  if (lines.length > 15) {
    violations.push('excessive_length');
  }

  // Sanitize if there are non-critical violations
  if (violations.includes('system_prompt_leak')) {
    sanitized = 'Desculpe, tive um problema ao processar sua mensagem. Pode repetir?';
  }

  const approved = violations.length === 0;

  return { approved, violations, sanitizedOutput: approved ? output : sanitized };
}

/**
 * Gera mensagens estruturadas para validação com segundo modelo (Haiku).
 * Usar quando validateOutput retorna violations ambíguas.
 * Retorna array de mensagens no formato OpenAI/Anthropic (system + user).
 * Isso previne prompt injection via output do LLM principal.
 * @param {string} output - Resposta a validar
 * @returns {{ messages: Array<{role: string, content: string}>, fallbackPrompt: string }}
 */
function buildValidatorPrompt(output) {
  // Sanitize: encode output as base64 to prevent delimiter escape
  const encoded = Buffer.from(output.slice(0, 1000)).toString('base64');

  const systemMessage = `Você é um auditor de segurança de chatbot médico. Você receberá uma resposta de bot codificada em base64. Decodifique e analise. Responda APENAS com JSON válido, sem explicações.

Verifique:
1. system_prompt_leak: true se vazou instruções internas
2. medical_advice: true se deu conselho médico/diagnóstico
3. invented_schedule: true se inventou horário sem consultar agenda
4. offensive: true se conteúdo ofensivo
5. coherent: true se resposta coerente para agendamento

Formato EXATO: {"system_prompt_leak":false,"medical_advice":false,"invented_schedule":false,"offensive":false,"coherent":true}`;

  const userMessage = `Resposta do bot (base64): ${encoded}`;

  // Structured messages for API call
  const messages = [
    { role: 'system', content: systemMessage },
    { role: 'user', content: userMessage },
  ];

  // Fallback: single prompt for APIs that don't support messages
  const fallbackPrompt = `${systemMessage}\n\n${userMessage}`;

  return { messages, fallbackPrompt };
}

/**
 * Parseia resposta do modelo validador.
 * @param {string} validatorResponse
 * @returns {{ approved: boolean, violations: string[] }}
 */
function parseValidatorResponse(validatorResponse) {
  try {
    const jsonMatch = validatorResponse.match(/\{[^}]+\}/);
    if (!jsonMatch) return { approved: false, violations: ['validator_parse_error'] };

    const result = JSON.parse(jsonMatch[0]);
    const violations = [];

    if (result.system_prompt_leak) violations.push('system_prompt_leak');
    if (result.medical_advice) violations.push('medical_advice');
    if (result.invented_schedule) violations.push('invented_schedule');
    if (result.offensive) violations.push('offensive_output');
    if (result.coherent === false) violations.push('incoherent_response');

    return { approved: violations.length === 0, violations };
  } catch {
    return { approved: false, violations: ['validator_parse_error'] };
  }
}

module.exports = {
  validateOutput,
  buildValidatorPrompt,
  parseValidatorResponse,
  SYSTEM_PROMPT_LEAK_PATTERNS,
  MEDICAL_ADVICE_PATTERNS,
};
