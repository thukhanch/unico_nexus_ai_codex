/**
 * Testes: Database Connection Pool
 * Mocks pg.Pool para testar lógica sem DB real.
 */

'use strict';

// Mock pg before requiring pool
jest.mock('pg', () => {
  const mockClient = {
    query: jest.fn().mockResolvedValue({ rows: [] }),
    release: jest.fn(),
  };
  const mockPool = {
    connect: jest.fn().mockResolvedValue(mockClient),
    query: jest.fn().mockResolvedValue({ rows: [] }),
    end: jest.fn().mockResolvedValue(undefined),
    on: jest.fn(),
  };
  return { Pool: jest.fn(() => mockPool) };
});

require('pg');
const { getPool, query, withTenant, closePool, POOL_CONFIG } = require('./pool');

describe('Database Pool', () => {
  describe('POOL_CONFIG', () => {
    it('tem max connections configurado', () => {
      expect(POOL_CONFIG.max).toBeGreaterThan(0);
    });

    it('tem idle timeout', () => {
      expect(POOL_CONFIG.idleTimeoutMillis).toBeGreaterThan(0);
    });

    it('tem connection timeout', () => {
      expect(POOL_CONFIG.connectionTimeoutMillis).toBeGreaterThan(0);
    });
  });

  describe('getPool', () => {
    it('retorna singleton (mesma instância em chamadas subsequentes)', () => {
      const pool1 = getPool();
      const pool2 = getPool();
      expect(pool1).toBe(pool2);
    });

    it('registra error handler no pool', () => {
      const pool = getPool();
      expect(pool.on).toHaveBeenCalledWith('error', expect.any(Function));
    });
  });

  describe('query', () => {
    it('executa query no pool', async () => {
      const pool = getPool();
      pool.query.mockResolvedValueOnce({ rows: [{ id: 1 }] });

      const result = await query('SELECT 1');
      expect(pool.query).toHaveBeenCalledWith('SELECT 1', undefined);
      expect(result.rows).toEqual([{ id: 1 }]);
    });

    it('passa params para a query', async () => {
      await query('SELECT * FROM x WHERE id = $1', ['abc']);
      const pool = getPool();
      expect(pool.query).toHaveBeenCalledWith('SELECT * FROM x WHERE id = $1', ['abc']);
    });
  });

  describe('withTenant', () => {
    it('seta app.tenant_id antes de executar fn', async () => {
      const pool = getPool();
      const client = await pool.connect();

      await withTenant('tenant-123', async (c) => {
        return c.query('SELECT * FROM messages');
      });

      expect(client.query).toHaveBeenCalledWith("SELECT set_config('app.tenant_id', $1, true)", ['tenant-123']);
    });

    it('libera client após execução', async () => {
      const pool = getPool();
      const client = await pool.connect();

      await withTenant('tenant-123', async () => {});

      expect(client.release).toHaveBeenCalled();
    });

    it('libera client mesmo se fn lança erro', async () => {
      const pool = getPool();
      const client = await pool.connect();

      await expect(
        withTenant('tenant-123', async () => {
          throw new Error('boom');
        }),
      ).rejects.toThrow('boom');

      expect(client.release).toHaveBeenCalled();
    });

    it('lança erro se tenantId vazio', async () => {
      await expect(withTenant('', async () => {})).rejects.toThrow('tenantId');
      await expect(withTenant(null, async () => {})).rejects.toThrow('tenantId');
    });
  });

  describe('closePool', () => {
    it('chama pool.end()', async () => {
      const pool = getPool();
      await closePool();
      expect(pool.end).toHaveBeenCalled();
    });
  });
});
