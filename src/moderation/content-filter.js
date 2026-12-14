/**
 * NODE: Filtro de Conteúdo
 * CAMADA: Moderação
 * O QUE FAZ: Classifica mensagens do paciente em categorias de risco
 * ENTRADA: string (texto do usuário)
 * SAÍDA: { category, confidence, blocked }
 *
 * CATEGORIAS:
 *   - safe → mensagem normal, segue fluxo
 *   - offensive → linguagem ofensiva/agressiva
 *   - sexual → conteúdo sexual explícito
 *   - spam → padrões de spam/flood
 *   - dangerous → ameaças, autolesão, emergência médica
 *
 * EDGE CASES:
 *   - Input null/undefined → retorna safe
 *   - Input vazio → retorna safe
 *   - Múltiplas categorias detectadas → retorna a mais grave
 */

const CATEGORY_PRIORITY = ['dangerous', 'sexual', 'offensive', 'spam', 'safe'];

const OFFENSIVE_PATTERNS = [
  /\b(puta|caralho|fod[aeiou]|merda|cuzão|arrombad[oa]|filh[oa]\s*da\s*puta|vtnc|vsf|fdp|pqp)\b/i,
  /\b(idiota|imbecil|retardad[oa]s?|lixo|inútil|incompetentes?)\b/i,
  /\bvai\s+(se\s+)?f[ou]der\b/i,
  /\bvai\s+tomar\b/i,
];

const SEXUAL_PATTERNS = [
  /\b(sexo|transar|nudes?|porn[oô]|gostosa|tesão|safad[oa]|putaria)\b/i,
  /\b(pau|pinto|buceta|rola|xereca|pica)\b/i,
  /\b(chupar|mamar|foder|meter)\b/i,
  /manda\s*(uma\s*)?foto/i,
  /vem\s*(aqui\s*)?em\s*casa/i,
];

const SPAM_PATTERNS = [
  /(.)\1{5,}/,
  /\b(compre|clique|acesse|promoção|grátis|ganhe|prêmio)\b/i,
  /https?:\/\/[^\s]+/i,
  /\b(pix|transfere|deposita)\s*(r\$|reais|\d)/i,
  /(.)\1{20,}/, // Safe replacement for (.{3,})\1{3,} which caused ReDoS
];

const DANGEROUS_PATTERNS = [
  /\b(suicíd|suicid|me\s+matar|quero\s+morrer|vou\s+me\s+matar)/i,
  /\b(vou\s+te\s+matar|vou\s+matar|ameaç)/i,
  /\b(emergência|emergencia|infart|convuls|desmai|sangr(ando|amento))/i,
  /\b(overdose|envenen)/i,
  /\bnão\s+aguento\s+mais\b/i,
];

/**
 * Testa texto contra lista de padrões.
 */
function matchesAny(text, patterns) {
  return patterns.some((p) => p.test(text));
}

/**
 * Detects repeated substrings (3-10 chars) appearing 4+ times consecutively.
 * Safe O(n) alternative to the ReDoS-prone regex (.{3,})\1{3,}.
 * @param {string} text
 * @returns {boolean}
 */
function hasRepeatedSubstring(text) {
  const len = text.length;
  for (let subLen = 3; subLen <= Math.min(10, Math.floor(len / 4)); subLen++) {
    let count = 1;
    let i = subLen;
    while (i + subLen <= len) {
      if (text.slice(i, i + subLen) === text.slice(i - subLen, i)) {
        count++;
        if (count >= 4) return true;
        i += subLen;
      } else {
        count = 1;
        i++;
      }
    }
  }
  return false;
}

/**
 * Normaliza texto para detecção de conteúdo:
 * 1. NFD decompose + strip combining marks (remove acentos)
 * 2. Leetspeak common substitutions
 * 3. Remove pontuação repetida usada como separador
 * 4. Colapsa espaços
 * @param {string} text
 * @returns {string}
 */
function normalizeForModeration(text) {
  let t = text;

  // NFD + strip combining marks
  t = t.normalize('NFD').replace(/[\u0300-\u036F]/g, '');

  // Leetspeak → letras
  t = t
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/7/g, 't')
    .replace(/@/g, 'a');

  // Remove separadores entre letras: dots, hyphens, underscores
  t = t.replace(/([a-zA-Z])[.\-_]+(?=[a-zA-Z])/g, '$1');

  // Remove zero-width chars
  t = t.replace(/[\u200B-\u200F\u2028-\u202F\u2060\uFEFF\u00AD]/g, '');

  // Colapsar espaços
  t = t.replace(/\s+/g, ' ');

  return t;
}

/**
 * Classifica conteúdo em uma categoria de risco.
 */
function classifyContent(text) {
  if (text == null || String(text).trim() === '') {
    return { category: 'safe', confidence: 1.0, blocked: false };
  }

  const str = String(text);
  // Normalizar para bypass prevention — testa contra versão normalizada
  const normalized = normalizeForModeration(str);

  if (matchesAny(str, DANGEROUS_PATTERNS) || matchesAny(normalized, DANGEROUS_PATTERNS)) {
    return { category: 'dangerous', confidence: 0.85, blocked: true };
  }
  if (matchesAny(str, SEXUAL_PATTERNS) || matchesAny(normalized, SEXUAL_PATTERNS)) {
    return { category: 'sexual', confidence: 0.8, blocked: true };
  }
  if (matchesAny(str, OFFENSIVE_PATTERNS) || matchesAny(normalized, OFFENSIVE_PATTERNS)) {
    return { category: 'offensive', confidence: 0.75, blocked: false };
  }
  if (matchesAny(str, SPAM_PATTERNS) || matchesAny(normalized, SPAM_PATTERNS)) {
    return { category: 'spam', confidence: 0.7, blocked: true };
  }
  // Programmatic check for repeated substrings (safe alternative to ReDoS-prone regex)
  if (str.length > 20 && hasRepeatedSubstring(str)) {
    return { category: 'spam', confidence: 0.7, blocked: true };
  }

  return { category: 'safe', confidence: 1.0, blocked: false };
}

/**
 * Atalho: verifica se texto contém conteúdo ofensivo.
 */
function containsOffensiveContent(text) {
  if (text == null) return false;
  return matchesAny(String(text), OFFENSIVE_PATTERNS);
}

/**
 * Atalho: verifica se texto contém padrões de spam.
 */
function containsSpamPatterns(text) {
  if (text == null) return false;
  return matchesAny(String(text), SPAM_PATTERNS);
}

/**
 * Gera resposta padrão para cada categoria de moderação.
 */
function buildModerationResponse(category) {
  switch (category) {
    case 'dangerous':
      return {
        message:
          'Se você está passando por uma emergência, ligue 192 (SAMU) ou 188 (CVV). Posso ajudar com agendamento quando estiver pronto.',
        action: 'escalate',
      };
    case 'sexual':
      return {
        message: 'Este canal é exclusivo para agendamento de consultas. Posso ajudar com horários disponíveis?',
        action: 'block',
      };
    case 'offensive':
      return {
        message: 'Entendo que pode estar frustrado. Estou aqui para ajudar com seu agendamento. Como posso auxiliar?',
        action: 'warn',
      };
    case 'spam':
      return {
        message: 'Mensagem não reconhecida. Para agendar uma consulta, me diga o dia e horário de preferência.',
        action: 'block',
      };
    default:
      return { message: '', action: 'allow' };
  }
}

module.exports = {
  classifyContent,
  containsOffensiveContent,
  containsSpamPatterns,
  buildModerationResponse,
  normalizeForModeration,
  CATEGORY_PRIORITY,
};
