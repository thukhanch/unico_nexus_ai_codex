const { exportUserData, formatExportForMessage, EXPORT_QUERIES } = require('./data-portability');

describe('data-portability', () => {
  function createMockDb(data = {}) {
    return async (sql, _params) => {
      for (const [key, rows] of Object.entries(data)) {
        if (sql.includes(key)) return { rows };
      }
      return { rows: [] };
    };
  }

  describe('exportUserData', () => {
    it('exporta dados com sucesso', async () => {
      const db = createMockDb({
        messages: [{ content: 'oi', created_at: '2026-01-01' }],
        conversation_history: [{ role: 'user', content: 'oi' }],
        appointments: [{ patient_name: 'João', date: '2026-02-01' }],
        consent_records: [{ accepted: true, consent_version: '2.0' }],
      });

      const result = await exportUserData('user1', 'tenant1', db);
      expect(result.success).toBe(true);
      expect(result.data.meta.source_id).toBe('user1');
      expect(result.data.meta.lgpd_article).toContain('Art. 18');
      expect(result.data.data.messages).toHaveLength(1);
      expect(result.data.data.appointments).toHaveLength(1);
    });

    it('retorna erro sem sourceId', async () => {
      const db = createMockDb();
      const result = await exportUserData('', 'tenant1', db);
      expect(result.success).toBe(false);
      expect(result.error).toContain('source_id');
    });

    it('retorna erro sem tenantId', async () => {
      const db = createMockDb();
      const result = await exportUserData('user1', '', db);
      expect(result.success).toBe(false);
      expect(result.error).toContain('tenant_id');
    });

    it('retorna erro sem dbQuery', async () => {
      const result = await exportUserData('user1', 'tenant1', null);
      expect(result.success).toBe(false);
      expect(result.error).toContain('dbQuery');
    });

    it('lida com erro de query graciosamente', async () => {
      const db = async () => {
        throw new Error('connection refused');
      };
      const result = await exportUserData('user1', 'tenant1', db);
      expect(result.success).toBe(true);
      expect(result.data.data.messages.error).toContain('Falha');
    });

    it('retorna arrays vazios quando não há dados', async () => {
      const db = createMockDb();
      const result = await exportUserData('user1', 'tenant1', db);
      expect(result.success).toBe(true);
      expect(result.data.data.messages).toEqual([]);
      expect(result.data.data.appointments).toEqual([]);
    });
  });

  describe('formatExportForMessage', () => {
    it('formata resumo legível', () => {
      const exportData = {
        meta: { exported_at: '2026-05-31T00:00:00Z' },
        data: {
          messages: [1, 2, 3],
          conversation_history: [1, 2],
          appointments: [1],
          consent_records: [1],
        },
      };
      const msg = formatExportForMessage(exportData);
      expect(msg).toContain('3'); // messages count
      expect(msg).toContain('Art. 18');
      expect(msg).toContain('DPO');
    });

    it('retorna fallback com dados null', () => {
      const msg = formatExportForMessage(null);
      expect(msg).toContain('Não foi possível');
    });

    it('lida com arrays vazios', () => {
      const exportData = {
        meta: { exported_at: '2026-05-31' },
        data: { messages: [], conversation_history: [], appointments: [], consent_records: [] },
      };
      const msg = formatExportForMessage(exportData);
      expect(msg).toContain('0');
    });
  });

  describe('EXPORT_QUERIES', () => {
    it('tem 4 queries definidas', () => {
      expect(EXPORT_QUERIES).toHaveLength(4);
    });

    it('todas usam parametrização ($1, $2)', () => {
      for (const q of EXPORT_QUERIES) {
        expect(q.sql).toContain('$1');
        expect(q.sql).toContain('$2');
      }
    });
  });
});
