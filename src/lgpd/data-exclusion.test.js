const {
  buildExclusionQueries,
  buildExclusionTransaction,
  buildExclusionReport,
  TABLES_WITH_PATIENT_DATA,
} = require('./data-exclusion');

describe('data-exclusion', () => {
  const sourceId = 'telegram_123456';
  const tenantId = '00000000-0000-0000-0000-000000000001';

  describe('buildExclusionQueries', () => {
    it('gera query para cada tabela com dados de paciente', () => {
      const { queries } = buildExclusionQueries(sourceId, tenantId);
      expect(queries).toHaveLength(TABLES_WITH_PATIENT_DATA.length);
    });

    it('cada query usa parameterized placeholders', () => {
      const { queries } = buildExclusionQueries(sourceId, tenantId);
      for (const q of queries) {
        expect(q.query).toContain('$1');
        expect(q.query).toContain('$2');
        expect(q.params).toEqual([sourceId, tenantId]);
      }
    });

    it('cada query é DELETE', () => {
      const { queries } = buildExclusionQueries(sourceId, tenantId);
      for (const q of queries) {
        expect(q.query).toMatch(/^DELETE FROM/);
      }
    });

    it('inclui tabela messages', () => {
      const { queries } = buildExclusionQueries(sourceId, tenantId);
      expect(queries.some((q) => q.table === 'messages')).toBe(true);
    });

    it('inclui tabela conversation_history', () => {
      const { queries } = buildExclusionQueries(sourceId, tenantId);
      expect(queries.some((q) => q.table === 'conversation_history')).toBe(true);
    });

    it('lança erro sem sourceId', () => {
      expect(() => buildExclusionQueries('', tenantId)).toThrow();
    });

    it('lança erro sem tenantId', () => {
      expect(() => buildExclusionQueries(sourceId, '')).toThrow();
    });

    it('inclui auditQuery para persistir trail da exclusão (H6)', () => {
      const { auditQuery } = buildExclusionQueries(sourceId, tenantId);
      expect(auditQuery).toBeDefined();
      expect(auditQuery.query).toContain('INSERT INTO audit_log');
      expect(auditQuery.query).toContain('data_exclusion');
      expect(auditQuery.params[0]).toBe(tenantId);
      expect(auditQuery.params[1]).toBe(sourceId);
    });

    it('audit trail inclui motivo LGPD Art. 18', () => {
      const { auditQuery } = buildExclusionQueries(sourceId, tenantId);
      const details = JSON.parse(auditQuery.params[2]);
      expect(details.reason).toContain('LGPD Art. 18');
      expect(details.tables).toEqual(TABLES_WITH_PATIENT_DATA);
    });

    it('aceita requestedBy e reason customizados', () => {
      const { auditQuery } = buildExclusionQueries(sourceId, tenantId, {
        requestedBy: 'dpo',
        reason: 'Solicitação via e-mail',
      });
      const details = JSON.parse(auditQuery.params[2]);
      expect(details.requested_by).toBe('dpo');
      expect(details.reason).toBe('Solicitação via e-mail');
    });

    it('retorna transactionWrapped=true (H8)', () => {
      const result = buildExclusionQueries(sourceId, tenantId);
      expect(result.transactionWrapped).toBe(true);
    });
  });

  describe('buildExclusionTransaction', () => {
    it('gera SQL com BEGIN/COMMIT', () => {
      const sql = buildExclusionTransaction(sourceId, tenantId);
      expect(sql).toContain('BEGIN;');
      expect(sql).toContain('COMMIT;');
    });

    it('inclui audit INSERT antes dos DELETEs', () => {
      const sql = buildExclusionTransaction(sourceId, tenantId);
      const auditPos = sql.indexOf('INSERT INTO audit_log');
      const deletePos = sql.indexOf('DELETE FROM');
      expect(auditPos).toBeLessThan(deletePos);
    });

    it('lança erro sem sourceId', () => {
      expect(() => buildExclusionTransaction('', tenantId)).toThrow();
    });
  });

  describe('buildExclusionReport', () => {
    it('calcula total de rows deletadas', () => {
      const results = [
        { table: 'messages', rowsDeleted: 5 },
        { table: 'conversations', rowsDeleted: 2 },
        { table: 'users', rowsDeleted: 0 },
      ];
      const report = buildExclusionReport(sourceId, tenantId, results);
      expect(report.total_rows_deleted).toBe(7);
    });

    it('lista apenas tabelas com dados deletados', () => {
      const results = [
        { table: 'messages', rowsDeleted: 3 },
        { table: 'users', rowsDeleted: 0 },
      ];
      const report = buildExclusionReport(sourceId, tenantId, results);
      expect(report.tables_affected).toEqual(['messages']);
    });

    it('inclui timestamp de execução', () => {
      const report = buildExclusionReport(sourceId, tenantId, []);
      expect(report.executed_at).toBeDefined();
      expect(new Date(report.executed_at).getTime()).not.toBeNaN();
    });

    it('inclui source_id e tenant_id', () => {
      const report = buildExclusionReport(sourceId, tenantId, []);
      expect(report.source_id).toBe(sourceId);
      expect(report.tenant_id).toBe(tenantId);
    });
  });
});
