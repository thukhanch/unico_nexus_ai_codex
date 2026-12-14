/**
 * NODE: Logger Estruturado
 * CAMADA: Observabilidade
 * O QUE FAZ: Produz logs JSON estruturados com níveis, timestamp e contexto
 * ENTRADA: nível + mensagem + metadata opcional
 * SAÍDA: linha JSON no stdout
 *
 * FEATURES:
 *   - JSON structured output (parseable por Loki, Datadog, CloudWatch)
 *   - tenant_id como campo de primeiro nível para filtro multi-tenant
 *   - request_id para correlação de request lifecycle
 *   - child() para criar sub-loggers com contexto fixo
 *
 * EDGE CASES:
 *   - metadata null → omite campo
 *   - nível inválido → usa 'info'
 *   - erro como metadata → extrai stack
 */

const LEVELS = ['debug', 'info', 'warn', 'error', 'fatal'];
const LEVEL_VALUES = { debug: 10, info: 20, warn: 30, error: 40, fatal: 50 };

let minLevel = process.env.LOG_LEVEL || 'info';

/**
 * Define nível mínimo de log.
 */
function setLevel(level) {
  if (LEVELS.includes(level)) {
    minLevel = level;
  }
}

/**
 * Retorna nível atual.
 */
function getLevel() {
  return minLevel;
}

/**
 * Formata uma entrada de log como JSON.
 */
function formatEntry(level, message, metadata, baseCtx) {
  const entry = {
    ts: new Date().toISOString(),
    level,
    msg: message,
  };

  // Campos de contexto base (tenant_id, request_id, etc.)
  if (baseCtx) {
    if (baseCtx.tenant_id) entry.tenant_id = baseCtx.tenant_id;
    if (baseCtx.request_id) entry.request_id = baseCtx.request_id;
    if (baseCtx.source_id) entry.source_id = baseCtx.source_id;
    if (baseCtx.component) entry.component = baseCtx.component;
  }

  if (metadata != null) {
    if (metadata instanceof Error) {
      entry.error = { name: metadata.name, message: metadata.message, stack: metadata.stack };
    } else if (typeof metadata === 'object') {
      // Extrair tenant_id/request_id do metadata se não veio do baseCtx
      if (metadata.tenant_id && !entry.tenant_id) entry.tenant_id = metadata.tenant_id;
      if (metadata.request_id && !entry.request_id) entry.request_id = metadata.request_id;
      if (metadata.source_id && !entry.source_id) entry.source_id = metadata.source_id;

      // Resto vai em ctx (excluindo os campos já promovidos)
      const rest = { ...metadata };
      delete rest.tenant_id;
      delete rest.request_id;
      delete rest.source_id;
      if (Object.keys(rest).length > 0) {
        entry.ctx = rest;
      }
    } else {
      entry.ctx = { value: metadata };
    }
  }

  return entry;
}

/**
 * Emite log se nível >= minLevel.
 * Retorna a entry (para testes) ou null se filtrado.
 */
function log(level, message, metadata, _baseCtx) {
  const validLevel = LEVELS.includes(level) ? level : 'info';

  if (LEVEL_VALUES[validLevel] < LEVEL_VALUES[minLevel]) {
    return null;
  }

  const entry = formatEntry(validLevel, message, metadata, _baseCtx);
  const line = JSON.stringify(entry);

  if (typeof process !== 'undefined' && process.stdout) {
    process.stdout.write(line + '\n');
  }

  return entry;
}

function debug(msg, meta) {
  return log('debug', msg, meta);
}
function info(msg, meta) {
  return log('info', msg, meta);
}
function warn(msg, meta) {
  return log('warn', msg, meta);
}
function error(msg, meta) {
  return log('error', msg, meta);
}
function fatal(msg, meta) {
  return log('fatal', msg, meta);
}

/**
 * Cria child logger com contexto fixo.
 * Útil para amarrar tenant_id + request_id em toda uma execução.
 *
 * @param {object} ctx - { tenant_id, request_id, source_id, component }
 * @returns {object} - logger com mesma API mas contexto pré-preenchido
 *
 * Exemplo:
 *   const reqLogger = logger.child({ tenant_id: 'abc', request_id: '123' });
 *   reqLogger.info('Mensagem recebida', { type: 'text' });
 *   // → {"ts":"...","level":"info","msg":"Mensagem recebida","tenant_id":"abc","request_id":"123","ctx":{"type":"text"}}
 */
function child(ctx) {
  return {
    debug: (msg, meta) => log('debug', msg, meta, ctx),
    info: (msg, meta) => log('info', msg, meta, ctx),
    warn: (msg, meta) => log('warn', msg, meta, ctx),
    error: (msg, meta) => log('error', msg, meta, ctx),
    fatal: (msg, meta) => log('fatal', msg, meta, ctx),
    child: (extraCtx) => child({ ...ctx, ...extraCtx }),
  };
}

module.exports = {
  log,
  debug,
  info,
  warn,
  error,
  fatal,
  child,
  setLevel,
  getLevel,
  formatEntry,
  LEVELS,
};
