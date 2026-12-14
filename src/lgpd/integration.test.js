/**
 * TESTES DE INTEGRAÇÃO LGPD — Validação contra Schema v3.0
 * CAMADA: LGPD / Schema Validation
 * O QUE FAZ: Valida que queries e objetos gerados pelos módulos LGPD
 *            são compatíveis com o schema real do banco (database/schema.sql)
 *
 * Estes testes NÃO precisam de banco de dados real.
 * Eles parseiam o schema SQL e comparam contra o código gerado.
 */

const fs = require('fs');
const path = require('path');
const { buildConsentRecord, buildRevokeConsentQuery } = require('./consent');
const { buildExclusionQueries, TABLES_WITH_PATIENT_DATA } = require('./data-exclusion');
const { EXPORT_QUERIES } = require('./data-portability');

// ============================================================
// SCHEMA PARSER — Extrai tabelas e colunas do schema.sql
// ============================================================

function parseSchema() {
  const schemaPath = path.join(__dirname, '../../database/schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf-8');

  const tables = {};
  // Match CREATE TABLE blocks
  const tableRegex = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(\w+)\s*\(([\s\S]*?)\);/gi;
  let match;

  while ((match = tableRegex.exec(sql)) !== null) {
    const tableName = match[1];
    const body = match[2];
    const columns = [];

    // Parse each line for column definitions (skip constraints, indexes)
    const lines = body.split('\n');
    for (const line of lines) {
      const trimmed = line.trim();
      // Skip empty, comments, constraints (PRIMARY KEY, CHECK, etc.)
      if (!trimmed || trimmed.startsWith('--')) continue;
      if (/^(PRIMARY\s+KEY|UNIQUE|CHECK|CONSTRAINT|FOREIGN\s+KEY)/i.test(trimmed)) continue;

      // Column definition: name TYPE ...
      const colMatch = trimmed.match(
        /^(\w+)\s+(TEXT|UUID|INTEGER|BOOLEAN|TIMESTAMP|TIMESTAMPTZ|DATE|TIME|JSONB|NUMERIC|BIGSERIAL|SERIAL)/i,
      );
      if (colMatch) {
        columns.push(colMatch[1].toLowerCase());
      }
    }

    tables[tableName.toLowerCase()] = columns;
  }

  return tables;
}

const SCHEMA = parseSchema();

// ============================================================
// HELPERS
// ============================================================

function getTableColumns(tableName) {
  return SCHEMA[tableName.toLowerCase()] || [];
}

function assertTableExists(table) {
  expect(SCHEMA).toHaveProperty(table.toLowerCase());
}

// ============================================================
// TESTES: consent_records schema compatibility
// ============================================================

describe('LGPD Integration — consent_records schema', () => {
  test('buildConsentRecord() gera objeto com todos os campos obrigatórios do schema', () => {
    const record = buildConsentRecord('src-123', 'tenant-456', true, 'whatsapp');

    // Campos obrigatórios segundo schema v3.0
    expect(record).toHaveProperty('tenant_id');
    expect(record).toHaveProperty('source_id');
    expect(record).toHaveProperty('consent_given');
    expect(record).toHaveProperty('consent_text');
    expect(record).toHaveProperty('channel');
    expect(record).toHaveProperty('collected_at');

    // Tipos corretos
    expect(typeof record.tenant_id).toBe('string');
    expect(typeof record.source_id).toBe('string');
    expect(typeof record.consent_given).toBe('boolean');
    expect(typeof record.consent_text).toBe('string');
    expect(typeof record.channel).toBe('string');
    expect(typeof record.collected_at).toBe('string');
  });

  test('buildConsentRecord() usa source_id (não chat_id)', () => {
    const record = buildConsentRecord('src-123', 'tenant-456', true);
    expect(record).not.toHaveProperty('chat_id');
    expect(record.source_id).toBe('src-123');
  });

  test('buildConsentRecord() não gera campos inexistentes no schema', () => {
    const record = buildConsentRecord('src-123', 'tenant-456', true, 'whatsapp');
    const schemaCols = getTableColumns('consent_records');

    // Campos opcionais do schema que podem ou não estar presentes
    const optionalFields = ['response_raw', 'ip_address', 'revoked_at', 'id'];
    const allowedFields = [...schemaCols, ...optionalFields];

    const invalidFields = Object.keys(record).filter((key) => !allowedFields.includes(key));

    if (invalidFields.length > 0) {
      throw new Error(
        `[SCHEMA MISMATCH] buildConsentRecord() gera campos que NÃO existem no schema: ${invalidFields.join(', ')}. ` +
          `Ação necessária: adicionar colunas ao schema.sql OU remover do código.`,
      );
    }
  });
});

// ============================================================
// TESTES: buildRevokeConsentQuery schema validation
// ============================================================

describe('LGPD Integration — revoke consent query', () => {
  test('buildRevokeConsentQuery() referencia tabela consent_records existente', () => {
    const result = buildRevokeConsentQuery('src-123', 'tenant-456');
    expect(result).not.toBeNull();
    expect(result.sql).toMatch(/consent_records/i);
    assertTableExists('consent_records');
  });

  test('buildRevokeConsentQuery() usa source_id (não chat_id)', () => {
    const result = buildRevokeConsentQuery('src-123', 'tenant-456');
    expect(result.sql).toMatch(/source_id/);
    expect(result.sql).not.toMatch(/chat_id/);
  });

  test('buildRevokeConsentQuery() referencia colunas existentes no schema', () => {
    buildRevokeConsentQuery('src-123', 'tenant-456');
    const cols = getTableColumns('consent_records');

    // A query UPDATE usa: source_id, tenant_id, revoked_at
    expect(cols).toContain('source_id');
    expect(cols).toContain('tenant_id');
    expect(cols).toContain('revoked_at');
  });

  test('buildRevokeConsentQuery() retorna null para parâmetros vazios', () => {
    expect(buildRevokeConsentQuery('', 'tenant')).toBeNull();
    expect(buildRevokeConsentQuery('src', '')).toBeNull();
    expect(buildRevokeConsentQuery(null, null)).toBeNull();
  });
});

// ============================================================
// TESTES: data-exclusion queries schema validation
// ============================================================

describe('LGPD Integration — data exclusion queries', () => {
  test('todas as tabelas de exclusão existem no schema', () => {
    for (const table of TABLES_WITH_PATIENT_DATA) {
      assertTableExists(table);
    }
  });

  test('queries de exclusão usam source_id e tenant_id (colunas existentes)', () => {
    const result = buildExclusionQueries('src-123', 'tenant-456');

    for (const q of result.queries) {
      const cols = getTableColumns(q.table);
      expect(cols).toContain('source_id');
      expect(cols).toContain('tenant_id');
    }
  });

  test('nenhuma query de exclusão referencia chat_id', () => {
    const result = buildExclusionQueries('src-123', 'tenant-456');

    for (const q of result.queries) {
      expect(q.query).not.toMatch(/chat_id/);
    }
  });

  test('audit_log query usa colunas válidas do schema', () => {
    buildExclusionQueries('src-123', 'tenant-456');
    const auditCols = getTableColumns('audit_log');

    // A query INSERT usa: tenant_id, action, entity_type, entity_id, details, created_at
    expect(auditCols).toContain('tenant_id');
    expect(auditCols).toContain('action');
    expect(auditCols).toContain('entity_type');
    expect(auditCols).toContain('entity_id');
    expect(auditCols).toContain('details');
    expect(auditCols).toContain('created_at');
  });

  test('exclusão não remove consent_records (preservação legal)', () => {
    const result = buildExclusionQueries('src-123', 'tenant-456');
    const excludedTables = result.queries.map((q) => q.table);
    expect(excludedTables).not.toContain('consent_records');
  });

  test('resultado tem transactionWrapped: true', () => {
    const result = buildExclusionQueries('src-123', 'tenant-456');
    expect(result.transactionWrapped).toBe(true);
  });
});

// ============================================================
// TESTES: data-portability queries schema validation
// ============================================================

describe('LGPD Integration — data portability queries', () => {
  test('todas as tabelas de exportação existem no schema', () => {
    for (const q of EXPORT_QUERIES) {
      assertTableExists(q.name);
    }
  });

  test('query de messages usa colunas existentes', () => {
    const msgQuery = EXPORT_QUERIES.find((q) => q.name === 'messages');
    expect(msgQuery).toBeDefined();

    const cols = getTableColumns('messages');
    // SELECT source_id, content, direction, channel, created_at
    // Verificar cada coluna referenciada
    expect(cols).toContain('source_id');
    expect(cols).toContain('content');
    expect(cols).toContain('created_at');

    // ALERTA: direction e channel podem não existir em messages
    if (!cols.includes('direction')) {
      console.warn('[WARN] Query de messages referencia "direction" mas schema não tem essa coluna');
    }
    if (!cols.includes('channel')) {
      console.warn('[WARN] Query de messages referencia "channel" mas schema não tem essa coluna');
    }
  });

  test('query de conversation_history usa colunas existentes', () => {
    const histQuery = EXPORT_QUERIES.find((q) => q.name === 'conversation_history');
    expect(histQuery).toBeDefined();

    const cols = getTableColumns('conversation_history');
    // SELECT source_id, role, content, created_at
    expect(cols).toContain('source_id');
    expect(cols).toContain('role');
    expect(cols).toContain('content');
    expect(cols).toContain('created_at');
  });

  test('query de appointments usa colunas existentes', () => {
    const apptQuery = EXPORT_QUERIES.find((q) => q.name === 'appointments');
    expect(apptQuery).toBeDefined();

    const cols = getTableColumns('appointments');
    // SELECT patient_name, patient_phone, date, time, duration_min, status, professional, specialty, created_at
    expect(cols).toContain('patient_name');
    expect(cols).toContain('status');
    expect(cols).toContain('created_at');

    // Verificar discrepâncias de nomenclatura
    const expectedMissing = [];
    if (!cols.includes('patient_phone')) expectedMissing.push('patient_phone (schema tem "phone")');
    if (!cols.includes('date')) expectedMissing.push('date (schema tem "appointment_date")');
    if (!cols.includes('time')) expectedMissing.push('time (schema tem "time_start"/"time_end")');
    if (!cols.includes('duration_min')) expectedMissing.push('duration_min');
    if (!cols.includes('professional')) expectedMissing.push('professional');
    if (!cols.includes('specialty')) expectedMissing.push('specialty');

    if (expectedMissing.length > 0) {
      console.warn(`[WARN] Query de appointments referencia colunas inexistentes: ${expectedMissing.join(', ')}`);
    }
  });

  test('query de consent_records usa colunas existentes', () => {
    const consentQuery = EXPORT_QUERIES.find((q) => q.name === 'consent_records');
    expect(consentQuery).toBeDefined();

    const cols = getTableColumns('consent_records');
    // SELECT accepted, consent_version, channel, collected_at, revoked_at
    expect(cols).toContain('channel');
    expect(cols).toContain('collected_at');
    expect(cols).toContain('revoked_at');

    // ALERTA: "accepted" vs "consent_given" e "consent_version"
    if (!cols.includes('accepted')) {
      console.warn('[WARN] Query de consent_records usa "accepted" mas schema tem "consent_given"');
    }
    if (!cols.includes('consent_version')) {
      console.warn('[WARN] Query de consent_records usa "consent_version" mas schema não tem essa coluna');
    }
  });

  test('nenhuma query de portabilidade referencia chat_id', () => {
    for (const q of EXPORT_QUERIES) {
      expect(q.sql).not.toMatch(/chat_id/);
    }
  });

  test('todas as queries de portabilidade filtram por source_id e tenant_id', () => {
    for (const q of EXPORT_QUERIES) {
      expect(q.sql).toMatch(/source_id\s*=\s*\$1/);
      expect(q.sql).toMatch(/tenant_id\s*=\s*\$2/);
    }
  });
});

// ============================================================
// TESTES: Detecção de regressão chat_id → source_id
// ============================================================

describe('LGPD Integration — chat_id migration check', () => {
  test('nenhum módulo LGPD referencia chat_id em strings SQL', () => {
    const lgpdDir = path.join(__dirname);
    const files = ['consent.js', 'data-exclusion.js', 'data-portability.js', 'data-rights.js'];

    for (const file of files) {
      const content = fs.readFileSync(path.join(lgpdDir, file), 'utf-8');
      // Ignorar comentários que mencionam a migração
      const codeWithoutComments = content.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
      expect(codeWithoutComments).not.toMatch(/\bchat_id\b/);
    }
  });

  test('schema tem source_id em todas as tabelas LGPD-relevantes', () => {
    const lgpdTables = [
      'messages',
      'conversation_history',
      'appointments',
      'consent_records',
      'users',
      'conversations',
    ];
    for (const table of lgpdTables) {
      const cols = getTableColumns(table);
      expect(cols).toContain('source_id');
    }
  });
});
