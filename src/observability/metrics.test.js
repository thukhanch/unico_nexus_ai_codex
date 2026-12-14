/**
 * Testes: Métricas de Performance
 */

'use strict';

const { startTimer, increment, getCounter, getHistogram, getMetrics, reset, metricKey } = require('./metrics');

describe('metrics', () => {
  beforeEach(() => {
    reset();
  });

  describe('metricKey', () => {
    it('retorna nome puro sem labels', () => {
      expect(metricKey('requests_total', {})).toBe('requests_total');
    });

    it('gera key com labels ordenados', () => {
      expect(metricKey('requests_total', { tenant_id: 'abc', method: 'GET' })).toBe(
        'requests_total{method="GET",tenant_id="abc"}',
      );
    });
  });

  describe('increment / getCounter', () => {
    it('incrementa por 1 por default', () => {
      increment('messages_received', { tenant_id: 'ten-1' });
      expect(getCounter('messages_received', { tenant_id: 'ten-1' })).toBe(1);
    });

    it('incrementa por valor customizado', () => {
      increment('bytes_processed', {}, 1024);
      increment('bytes_processed', {}, 2048);
      expect(getCounter('bytes_processed')).toBe(3072);
    });

    it('counters são independentes por labels', () => {
      increment('requests', { tenant_id: 'a' });
      increment('requests', { tenant_id: 'b' });
      increment('requests', { tenant_id: 'a' });
      expect(getCounter('requests', { tenant_id: 'a' })).toBe(2);
      expect(getCounter('requests', { tenant_id: 'b' })).toBe(1);
    });

    it('retorna 0 para counter inexistente', () => {
      expect(getCounter('nope')).toBe(0);
    });
  });

  describe('startTimer / getHistogram', () => {
    it('registra duração em seconds', () => {
      const end = startTimer('op_duration', { op: 'test' });
      // Simulate small delay
      const elapsed = end();
      expect(elapsed).toBeGreaterThanOrEqual(0);
      expect(elapsed).toBeLessThan(1); // should be < 1s

      const stats = getHistogram('op_duration', { op: 'test' });
      expect(stats.count).toBe(1);
      expect(stats.sum).toBeGreaterThan(0);
    });

    it('acumula múltiplas observações', () => {
      const labels = { tenant_id: 'x' };
      for (let i = 0; i < 10; i++) {
        const end = startTimer('fast_op', labels);
        end();
      }
      const stats = getHistogram('fast_op', labels);
      expect(stats.count).toBe(10);
      expect(stats.p50).toBeDefined();
      expect(stats.p95).toBeDefined();
    });

    it('retorna null para histogram inexistente', () => {
      expect(getHistogram('nope')).toBeNull();
    });
  });

  describe('getMetrics', () => {
    it('retorna string com counters e histograms', () => {
      increment('msg_total', { ch: 'wa' }, 5);
      const end = startTimer('latency', { tenant_id: 't1' });
      end();

      const output = getMetrics();
      expect(output).toContain('msg_total{ch="wa"} 5');
      expect(output).toContain('latency{tenant_id="t1"}_count 1');
      expect(output).toContain('latency{tenant_id="t1"}_sum');
      expect(output).toContain('latency{tenant_id="t1"}_p95');
    });

    it('retorna vazio após reset', () => {
      increment('x');
      reset();
      expect(getMetrics()).toBe('');
    });
  });

  describe('reset', () => {
    it('limpa todos os dados', () => {
      increment('a');
      const end = startTimer('b');
      end();
      reset();
      expect(getCounter('a')).toBe(0);
      expect(getHistogram('b')).toBeNull();
    });
  });
});
