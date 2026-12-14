// Node: Compila Prompt do Tenant
// Posição: entre "Monta Contexto" e "AGENTE DE I.A."
// Tipo: Code (JavaScript) — runOnceForAllItems
//
// Input esperado:
//   - $('Monta Contexto').first().json.contexto → histórico formatado
//   - $('Monta Contexto').first().json.text → mensagem do usuário
//   - $('Monta Contexto').first().json.source_id → ID do remetente
//   - $('Busca Tenant').first().json → config do tenant (da tabela tenants)
//
// Output:
//   - json.text → mensagem do usuário
//   - json.systemPrompt → prompt compilado com dados do tenant
//
// NOTA: Este script lê prompts/base-prompt.md como template único.
//       Para uso dentro do n8n Code node, copiar a lógica de substituição
//       mas manter o template inline (Code nodes não leem filesystem).

const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');

const TEMPLATE_PATH = path.resolve(__dirname, '..', 'prompts', 'base-prompt.md');
const TENANTS_DIR = path.resolve(__dirname, '..', 'prompts', 'tenants');

function loadTemplate() {
  const raw = fs.readFileSync(TEMPLATE_PATH, 'utf-8');
  const bodyStart = raw.indexOf('# Agente Universal');
  return bodyStart >= 0 ? raw.slice(bodyStart) : raw;
}

function loadTenantConfig(tenantName) {
  // Path traversal protection
  if (!/^[a-z0-9][a-z0-9._-]*$/i.test(tenantName)) {
    throw new Error(`Nome de tenant inválido: ${tenantName}`);
  }
  const filePath = path.resolve(TENANTS_DIR, `${tenantName}.yaml`);
  // Ensure resolved path is still within TENANTS_DIR
  if (!filePath.startsWith(path.resolve(TENANTS_DIR))) {
    throw new Error(`Path traversal detectado: ${tenantName}`);
  }
  const raw = fs.readFileSync(filePath, 'utf-8');
  const cleaned = raw.replace(/^---\s*$/gm, '').trim();
  return yaml.load(cleaned);
}

function flattenConfig(obj, prefix = '') {
  const result = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value != null && typeof value === 'object' && !Array.isArray(value)) {
      Object.assign(result, flattenConfig(value, `${prefix}${key}_`));
    } else if (Array.isArray(value)) {
      result[`${prefix}${key}`] = value.join(', ');
    } else {
      result[`${prefix}${key}`] = String(value ?? '');
    }
  }
  return result;
}

// Variáveis que NÃO devem ser substituídas no template (injetadas de outra forma)
const RESERVED_VARS = new Set(['contexto']);

// Fallbacks seguros para variáveis críticas que não podem ficar vazias
const SAFE_DEFAULTS = {
  regra_emergencia:
    'Em caso de emergência médica, oriente o paciente a ligar para o SAMU (192) ou ir ao pronto-socorro mais próximo. Não tente diagnosticar ou tratar emergências.',
  regra_escalonamento:
    'Se o paciente solicitar atendimento humano, parecer frustrado após 3 tentativas, ou se você não souber responder com segurança, diga: "Vou transferir você para nossa equipe. Um atendente entrará em contato em breve." e escale imediatamente.',
  profissional_nome: 'Assistente Virtual',
  profissional_especialidade: 'Atendimento',
  horario_atendimento: 'Segunda a Sexta, 8h às 18h',
  timezone: 'America/Sao_Paulo',
};

function compilePrompt(template, vars) {
  return template.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (match, key) => {
    if (RESERVED_VARS.has(key)) {
      // Não substituir — contexto é injetado como mensagens separadas no LLM
      return '';
    }
    const value = vars[key];
    if (value != null && value !== '') {
      return value;
    }
    // Usar fallback seguro se disponível, senão string vazia
    if (key in SAFE_DEFAULTS) {
      return SAFE_DEFAULTS[key];
    }
    if (!(key in vars)) {
      console.warn(`[compila-prompt] WARN: variável ausente sem fallback: {{ ${key} }}`);
    }
    return '';
  });
}

// Quando chamado via CLI: node scripts/node-compila-prompt.js <tenant-yaml>
if (require.main === module) {
  const tenantArg = process.argv[2];
  if (!tenantArg) {
    console.error('Uso: node scripts/node-compila-prompt.js <tenant>');
    console.error('  Ex: node scripts/node-compila-prompt.js dr-joao-jose');
    process.exit(1);
  }

  const config = loadTenantConfig(tenantArg);
  const vars = flattenConfig(config);

  // Contexto temporal — timezone do tenant ou default São Paulo
  const tz = vars.timezone || 'America/Sao_Paulo';
  const now = new Date();
  const formatter = new Intl.DateTimeFormat('pt-BR', { timeZone: tz, weekday: 'long' });
  const dateFormatter = new Intl.DateTimeFormat('sv-SE', { timeZone: tz }); // YYYY-MM-DD

  vars.data_hoje = dateFormatter.format(now);
  vars.dia_semana = formatter.format(now);
  vars.timezone = tz;

  const template = loadTemplate();
  const compiled = compilePrompt(template, vars);
  console.log(compiled);
  process.exit(0);
}

module.exports = { loadTemplate, loadTenantConfig, flattenConfig, compilePrompt, RESERVED_VARS };
