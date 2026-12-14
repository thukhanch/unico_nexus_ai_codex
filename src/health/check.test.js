const { runCheck, runAllChecks, checkDatabase, checkN8n, checkTunnel, STATUS } = require('./check');

describe('health/check', () => {
  describe('runCheck', () => {
    it('retorna pass quando fn resolve true', async () => {
      const result = await runCheck('test', async () => true);
      expect(result.name).toBe('test');
      expect(result.status).toBe('pass');
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
      expect(result.error).toBeUndefined();
    });

    it('retorna fail quando fn resolve false', async () => {
      const result = await runCheck('test', async () => false);
      expect(result.status).toBe('fail');
    });

    it('retorna fail com error quando fn rejeita', async () => {
      const result = await runCheck('test', async () => { throw new Error('boom'); });
      expect(result.status).toBe('fail');
      expect(result.error).toBe('boom');
    });

    it('retorna fail com timeout quando fn demora', async () => {
      const result = await runCheck('slow', () => new Promise((r) => setTimeout(r, 5000)), 50);
      expect(result.status).toBe('fail');
      expect(result.error).toBe('timeout');
    });
  });

  describe('runAllChecks', () => {
    it('retorna healthy quando todos passam', async () => {
      const checks = [
        { name: 'a', fn: async () => true },
        { name: 'b', fn: async () => true },
      ];
      const result = await runAllChecks(checks);
      expect(result.status).toBe(STATUS.healthy);
      expect(result.checks).toHaveLength(2);
      expect(result.timestamp).toBeDefined();
    });

    it('retorna down quando todos falham', async () => {
      const checks = [
        { name: 'a', fn: async () => false },
        { name: 'b', fn: async () => { throw new Error('x'); } },
      ];
      const result = await runAllChecks(checks);
      expect(result.status).toBe(STATUS.down);
    });

    it('retorna degraded quando parcial', async () => {
      const checks = [
        { name: 'a', fn: async () => true },
        { name: 'b', fn: async () => false },
      ];
      const result = await runAllChecks(checks);
      expect(result.status).toBe(STATUS.degraded);
    });
  });

  describe('checkDatabase', () => {
    it('retorna true quando query retorna ok=1', async () => {
      const mockQuery = async () => ({ rows: [{ ok: 1 }] });
      expect(await checkDatabase(mockQuery)).toBe(true);
    });

    it('retorna false quando query retorna vazio', async () => {
      const mockQuery = async () => ({ rows: [] });
      expect(await checkDatabase(mockQuery)).toBe(false);
    });
  });

  describe('checkN8n', () => {
    it('retorna true quando status 200', async () => {
      const mockFetch = async () => ({ ok: true, status: 200 });
      expect(await checkN8n('http://localhost:5678', mockFetch)).toBe(true);
    });

    it('retorna false quando status 500', async () => {
      const mockFetch = async () => ({ ok: false, status: 500 });
      expect(await checkN8n('http://localhost:5678', mockFetch)).toBe(false);
    });
  });

  describe('checkTunnel', () => {
    it('retorna true quando status < 500', async () => {
      const mockFetch = async () => ({ ok: true, status: 200 });
      expect(await checkTunnel('https://tunnel.example.com', mockFetch)).toBe(true);
    });

    it('retorna true para 404 (tunnel ativo mas rota não existe)', async () => {
      const mockFetch = async () => ({ ok: false, status: 404 });
      expect(await checkTunnel('https://tunnel.example.com', mockFetch)).toBe(true);
    });

    it('retorna false para 502 (tunnel down)', async () => {
      const mockFetch = async () => ({ ok: false, status: 502 });
      expect(await checkTunnel('https://tunnel.example.com', mockFetch)).toBe(false);
    });
  });
});
