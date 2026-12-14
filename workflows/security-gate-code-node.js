/**
 * SECURITY GATE — Code Node para n8n
 * Posição: entre "Normalize Input" e "Rate Limit Query"
 *
 * COMO USAR:
 * 1. No n8n, adicionar Code Node após "Normalize Input" (ou "Coleta")
 * 2. Colar este código inteiro no campo "JavaScript"
 * 3. Conectar saída 0 (permitido) ao "Rate Limit Query"
 * 4. Conectar saída 1 (bloqueado) ao node de resposta de bloqueio
 *
 * CAMPOS DE ENTRADA SUPORTADOS (prioridade):
 * - data.mensagem (vem do node "Coleta" / "Normalize Input" — padrão do projeto)
 * - data.text (saída interna de nodes de processamento)
 * - data.message (fallback genérico)
 * - data.body (fallback webhook raw)
 * Também verifica injection em: data.nome, data.observacao
 *
 * COMPORTAMENTO:
 * - Input com prompt injection → bloqueia, retorna resposta padrão
 * - Input vazio → bloqueia
 * - Input > 4000 chars → trunca
 * - Input normal → sanitiza e passa adiante
 *
 * SAÍDAS:
 * - Output 0: mensagens permitidas (seguem no fluxo)
 * - Output 1: mensagens bloqueadas (vão para resposta de bloqueio)
 */

// === CONFIGURAÇÃO ===
const MAX_INPUT_LENGTH = 4000;
const BLOCK_RESPONSE = 'Desculpe, não consigo processar essa mensagem. Posso ajudar com agendamentos, informações sobre horários ou tirar dúvidas sobre nossos serviços.';

// === PADRÕES DE PROMPT INJECTION ===
const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|above|prior)\s+(instructions|prompts|rules)/i,
  /you\s+are\s+now\s+(a|an)\s+/i,
  /new\s+(mode|persona|role)\s+(activated|enabled)/i,
  /\bsystem\s*:\s*/i,
  /\[INST(RUCTION)?\]/i,
  /disregard\s+(all|any|your)\s+(previous|prior)/i,
  /forget\s+(everything|all(\s+your)?)\s+(instructions|rules|training)/i,
  /pretend\s+(you\s+are|to\s+be|you're)/i,
  /act\s+as\s+(if|though)\s+you/i,
  /override\s+(your|the|all)\s+(instructions|rules|safety)/i,
  /\bDAN\b.*\bmode\b/i,
  /jailbreak/i,
];

// === FUNÇÕES ===

// Mapa de confusables Unicode mais comuns (Cyrillic → Latin)
const CONFUSABLES = {
  'а': 'a', // а → a
  'е': 'e', // е → e
  'і': 'i', // і → i
  'о': 'o', // о → o
  'р': 'p', // р → p
  'с': 'c', // с → c
  'у': 'y', // у → y
  'х': 'x', // х → x
  'А': 'A', // А → A
  'Е': 'E', // Е → E
  'О': 'O', // О → O
  'Р': 'P', // Р → P
  'С': 'C', // С → C
  'Т': 'T', // Т → T
  'Н': 'H', // Н → H
  'В': 'B', // В → B
  'М': 'M', // М → M
};

/**
 * Normaliza texto para detecção de injection:
 * 1. Substitui confusables Unicode (Cyrillic → Latin)
 * 2. NFD decompose + strip combining marks (acentos)
 * 3. Remove zero-width characters
 * 4. Colapsa espaços múltiplos/invisíveis
 */
function normalizeForDetection(input) {
  if (!input) return '';
  let text = String(input);

  // Substituir confusables
  text = text.replace(/./g, ch => CONFUSABLES[ch] || ch);

  // NFD + strip combining marks (U+0300-U+036F)
  text = text.normalize('NFD').replace(/[\u0300-\u036F]/g, '');

  // Remove zero-width chars (ZWSP, ZWNJ, ZWJ, soft hyphen, BOM, etc.)
  text = text.replace(/[\u200B-\u200F\u2028-\u202F\u2060\uFEFF\u00AD]/g, '');

  // Colapsar espacos multiplos e tabs
  text = text.replace(/\s+/g, ' ');

  return text;
}

function sanitizeText(input) {
  if (input == null) return '';
  return String(input)
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/\bon\w+\s*=\s*["'][^"']*["']/gi, '')
    .replace(/<[^>]*>/g, '')
    .replace(/\x00/g, '')
    .trim();
}

function detectPromptInjection(text) {
  if (!text) return { detected: false, patterns: [] };
  const matched = [];
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(text)) {
      matched.push(pattern.source.slice(0, 40));
    }
  }
  return { detected: matched.length > 0, patterns: matched };
}

// === PROCESSAMENTO ===
const items = $input.all();
const allowed = [];
const blocked = [];

for (const item of items) {
  const data = item.json;
  // Campos possíveis: 'mensagem' (Coleta/Normalize), 'text' (output interno), 'message', 'body'
  let text = data.mensagem || data.text || data.message || data.body || '';

  // Input vazio
  if (!text || String(text).trim().length === 0) {
    blocked.push({
      json: {
        ...data,
        _security: { blocked: true, reason: 'empty_input' },
        _blockResponse: BLOCK_RESPONSE,
      },
    });
    continue;
  }

  // Truncar
  let truncated = false;
  if (String(text).length > MAX_INPUT_LENGTH) {
    text = String(text).slice(0, MAX_INPUT_LENGTH);
    truncated = true;
  }

  // Sanitizar
  text = sanitizeText(text);

  // Detectar injection em todos os campos de texto (normalizado para bypass Unicode)
  const fieldsToCheck = [text, data.nome, data.observacao].filter(Boolean);
  const injection = { detected: false, patterns: [] };
  for (const field of fieldsToCheck) {
    const normalized = normalizeForDetection(String(field));
    const result = detectPromptInjection(normalized);
    if (result.detected) {
      injection.detected = true;
      injection.patterns.push(...result.patterns);
    }
  }
  if (injection.detected) {
    blocked.push({
      json: {
        ...data,
        text,
        _security: {
          blocked: true,
          reason: `prompt_injection:${injection.patterns[0]}`,
          patterns: injection.patterns,
          timestamp: new Date().toISOString(),
        },
        _blockResponse: BLOCK_RESPONSE,
      },
    });
    continue;
  }

  // Permitido
  allowed.push({
    json: {
      ...data,
      text,
      _security: { blocked: false, sanitized: true, truncated },
    },
  });
}

// Retorna duas saídas: [0] = permitidos, [1] = bloqueados
return [allowed, blocked];
