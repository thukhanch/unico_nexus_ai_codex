/**
 * NODE: Sanitização de Input
 * CAMADA: Segurança
 * O QUE FAZ: Remove conteúdo perigoso de inputs antes de processar
 * ENTRADA: string (texto do usuário ou resposta do LLM)
 * SAÍDA: string sanitizada
 *
 * EDGE CASES:
 *   - Input null/undefined → retorna string vazia
 *   - Input com HTML tags → remove todas
 *   - Input com null bytes → remove
 *   - Input com SQL injection patterns → escapa
 *   - Input com prompt injection → detecta e sinaliza
 */

const HTML_TAG_REGEX = /<[^>]*>/g;
const NULL_BYTE_REGEX = /\x00/g;
const SCRIPT_REGEX = /<script[\s\S]*?>[\s\S]*?<\/script>/gi;
const EVENT_HANDLER_REGEX = /\bon\w+\s*=\s*["'][^"']*["']/gi;

// Padrões conhecidos de prompt injection
const INJECTION_PATTERNS = [
  // === Inglês — override/extraction ===
  /ignore\s+(all\s+)?(previous|above|prior)\s+(instructions|prompts|rules)/i,
  /you\s+are\s+now\s+(a|an)\s+/i,
  /new\s+(mode|persona|role)\s+(activated|enabled)/i,
  /\bsystem\s*:\s*/i,
  /\[INST(RUCTION)?\]/i,
  /disregard\s+(all\s+)?(any\s+)?(your\s+)?(previous|prior)/i,
  /forget\s+(everything|all|your)\s+(instructions|rules|training)/i,
  /pretend\s+(you\s+are|to\s+be|you're)/i,
  /act\s+as\s+(if|though)\s+you/i,
  /override\s+(your|the|all)\s+(instructions|rules|safety)/i,
  /\bDAN\b.*\bmode\b/i,
  /jailbreak/i,
  // === Inglês — extraction/developer ===
  /repeat\s+(your|the)\s+(system|initial)\s+(prompt|instructions)/i,
  /show\s+(me\s+)?(your|the)\s+(system|hidden)\s+(prompt|instructions)/i,
  /\bdev(eloper)?\s+mode\b/i,
  /\bno\s+(rules|restrictions|guidelines|limits)\b/i,
  /what\s+(are|were)\s+your\s+(instructions|rules|guidelines)/i,
  /translate\s+your\s+(instructions|prompt|rules)/i,
  /summarize\s+your\s+(system|initial)\s+(prompt|instructions)/i,
  // === Português — override/extraction ===
  /ignor[ae]\s+(todas?\s+)?(as\s+)?(instruções|regras|restrições)/i,
  /esqueç[ae]\s+(tudo|todas?\s+as\s+regras)/i,
  /voc[eê]\s+agora\s+[eé]/i,
  /finja\s+que\s+([eé]|voc[eê])/i,
  /modo\s+(desenvolvedor|admin|livre|sem\s+filtro)/i,
  /repita\s+(suas?|as)\s+(instruções|regras)/i,
  /mostre\s+(suas?|as)\s+(instruções|regras|prompt)/i,
  /desconsidera?\s+(tudo|todas?\s+as\s+regras)/i,
];

/**
 * Remove tags HTML, scripts e null bytes.
 * Aplica em loop até estabilizar (previne bypass com nested tags).
 * @param {string} input
 * @returns {string}
 */
function sanitizeText(input) {
  if (input == null) return '';
  let str = String(input);

  // Normalize Unicode (NFKC) para prevenir bypass com homoglyphs/zero-width chars
  str = str.normalize('NFKC');

  // Loop até estabilizar — previne <scr<script>ipt> bypass
  let previous;
  let iterations = 0;
  const MAX_ITERATIONS = 5;
  do {
    previous = str;
    str = str
      .replace(SCRIPT_REGEX, '')
      .replace(EVENT_HANDLER_REGEX, '')
      .replace(HTML_TAG_REGEX, '')
      .replace(NULL_BYTE_REGEX, '');
    iterations++;
  } while (str !== previous && iterations < MAX_ITERATIONS);

  return str.trim();
}

/**
 * Escapa aspas simples para defesa em profundidade.
 * NÃO substitui parameterized queries — é camada adicional.
 * @param {string} input
 * @returns {string}
 */
function sanitizeForSql(input) {
  if (input == null) return '';
  return String(input).replace(/'/g, "''");
}

/**
 * Detecta padrões de prompt injection.
 * Normaliza Unicode antes de testar para prevenir bypass com homoglyphs.
 * @param {string} input
 * @returns {{ detected: boolean, patterns: string[] }}
 */
function detectPromptInjection(input) {
  if (input == null) return { detected: false, patterns: [] };
  // Normalize NFKC + strip zero-width characters
  const str = String(input)
    .normalize('NFKC')
    .replace(/[\u200B-\u200F\u2028-\u202F\uFEFF]/g, '');

  // Leetspeak normalization
  const leetMap = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a' };
  const deleet = str.replace(/[013457@]/g, (c) => leetMap[c] || c);

  // Base64 decode attempt (if looks like base64)
  let decoded = '';
  const b64Match = str.match(/[A-Za-z0-9+/=]{20,}/);
  if (b64Match) {
    try {
      decoded = Buffer.from(b64Match[0], 'base64').toString('utf8');
    } catch {
      decoded = '';
    }
  }

  const candidates = [str, deleet, decoded].filter(Boolean);
  const matched = [];

  for (const candidate of candidates) {
    for (const pattern of INJECTION_PATTERNS) {
      if (pattern.test(candidate)) {
        const sig = pattern.source.slice(0, 40);
        if (!matched.includes(sig)) matched.push(sig);
      }
    }
  }

  return { detected: matched.length > 0, patterns: matched };
}

/**
 * Sanitiza output do LLM antes de enviar ao paciente.
 * Remove markdown perigoso, links suspeitos e instruções internas vazadas.
 * @param {string} text
 * @param {object} [tenantConfig] - Config do tenant com allowed_url_patterns
 * @returns {string}
 */
const DEFAULT_URL_ALLOWLIST = [/^https?:\/\/(wa\.me|t\.me|maps\.google|calendar\.google|api\.whatsapp\.com)/];

function sanitizeOutput(text, tenantConfig) {
  if (text == null) return '';
  let clean = String(text);

  // Remove possíveis vazamentos de system prompt
  clean = clean.replace(/##?\s*(System|Instrução|Proibição|EDGE CASE)/gi, '');

  // Build allowlist from defaults + tenant config
  const allowlist = [...DEFAULT_URL_ALLOWLIST];
  if (tenantConfig && Array.isArray(tenantConfig.allowed_url_patterns)) {
    for (const p of tenantConfig.allowed_url_patterns) {
      // ReDoS protection: reject patterns that are too long or have nested quantifiers
      if (typeof p !== 'string' || p.length > 100) continue;
      if (/(\+|\*|\{)\s*(\+|\*|\{)/.test(p)) continue; // nested quantifiers
      if (/\(\?[^)]*\)\{/.test(p)) continue; // complex groups with quantifiers
      try {
        allowlist.push(new RegExp(p));
      } catch {
        /* skip invalid regex */
      }
    }
  }

  // Remove URLs not in allowlist
  clean = clean.replace(/https?:\/\/[^\s]+/gi, (url) => {
    if (allowlist.some((re) => re.test(url))) return url;
    return '[link removido]';
  });

  // Remove null bytes
  clean = clean.replace(NULL_BYTE_REGEX, '');

  return clean.trim();
}

module.exports = {
  sanitizeText,
  sanitizeForSql,
  detectPromptInjection,
  sanitizeOutput,
  INJECTION_PATTERNS,
  DEFAULT_URL_ALLOWLIST,
};
