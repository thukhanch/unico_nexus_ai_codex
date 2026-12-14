const { log, debug, info, warn, error, fatal, child, setLevel, getLevel, formatEntry, LEVELS } = require('./logger');

describe('logger', () => {
  let originalWrite;
  let output;

  beforeEach(() => {
    output = [];
    originalWrite = process.stdout.write;
    process.stdout.write = (str) => {
      output.push(str);
    };
    setLevel('info');
  });

  afterEach(() => {
    process.stdout.write = originalWrite;
  });

  describe('formatEntry', () => {
    it('cria entry com ts, level e msg', () => {
      const entry = formatEntry('info', 'hello');
      expect(entry.ts).toBeDefined();
      expect(entry.level).toBe('info');
      expect(entry.msg).toBe('hello');
      expect(entry.ctx).toBeUndefined();
    });

    it('inclui ctx quando metadata é objeto (sem campos promovíveis)', () => {
      const entry = formatEntry('warn', 'test', { foo: 'bar' });
      expect(entry.ctx).toEqual({ foo: 'bar' });
    });

    it('promove tenant_id para campo top-level', () => {
      const entry = formatEntry('info', 'test', { tenant_id: 'abc', action: 'login' });
      expect(entry.tenant_id).toBe('abc');
      expect(entry.ctx).toEqual({ action: 'login' });
    });

    it('promove request_id e source_id', () => {
      const entry = formatEntry('info', 'test', { request_id: 'r1', source_id: 's1' });
      expect(entry.request_id).toBe('r1');
      expect(entry.source_id).toBe('s1');
      expect(entry.ctx).toBeUndefined(); // nada sobrou
    });

    it('extrai stack quando metadata é Error', () => {
      const err = new Error('boom');
      const entry = formatEntry('error', 'falhou', err);
      expect(entry.error.name).toBe('Error');
      expect(entry.error.message).toBe('boom');
      expect(entry.error.stack).toContain('boom');
    });

    it('wrapa primitivo em ctx.value', () => {
      const entry = formatEntry('info', 'count', 42);
      expect(entry.ctx).toEqual({ value: 42 });
    });

    it('omite ctx quando metadata é null', () => {
      const entry = formatEntry('info', 'clean', null);
      expect(entry.ctx).toBeUndefined();
      expect(entry.error).toBeUndefined();
    });

    it('usa baseCtx para preencher tenant_id e component', () => {
      const baseCtx = { tenant_id: 'xyz', component: 'calendar' };
      const entry = formatEntry('info', 'slot check', { slots: 5 }, baseCtx);
      expect(entry.tenant_id).toBe('xyz');
      expect(entry.component).toBe('calendar');
      expect(entry.ctx).toEqual({ slots: 5 });
    });
  });

  describe('log', () => {
    it('emite JSON no stdout', () => {
      log('info', 'test msg');
      expect(output.length).toBe(1);
      const parsed = JSON.parse(output[0]);
      expect(parsed.msg).toBe('test msg');
      expect(parsed.level).toBe('info');
    });

    it('filtra logs abaixo do nível mínimo', () => {
      setLevel('warn');
      const result = log('info', 'should not appear');
      expect(result).toBeNull();
      expect(output.length).toBe(0);
    });

    it('usa info para nível inválido', () => {
      const entry = log('banana', 'fallback');
      expect(entry.level).toBe('info');
    });
  });

  describe('level helpers', () => {
    it('debug não emite quando minLevel é info', () => {
      const result = debug('hidden');
      expect(result).toBeNull();
    });

    it('debug emite quando minLevel é debug', () => {
      setLevel('debug');
      const result = debug('visible');
      expect(result).not.toBeNull();
      expect(result.level).toBe('debug');
    });

    it('info emite com minLevel info', () => {
      const result = info('hello');
      expect(result.level).toBe('info');
    });

    it('warn emite', () => {
      const result = warn('cuidado');
      expect(result.level).toBe('warn');
    });

    it('error emite', () => {
      const result = error('falhou');
      expect(result.level).toBe('error');
    });

    it('fatal emite', () => {
      const result = fatal('morreu');
      expect(result.level).toBe('fatal');
    });
  });

  describe('child logger', () => {
    it('cria logger com contexto fixo (tenant_id)', () => {
      const reqLog = child({ tenant_id: 'tenant-abc', request_id: 'req-1' });
      const entry = reqLog.info('Mensagem recebida', { type: 'text' });
      expect(entry.tenant_id).toBe('tenant-abc');
      expect(entry.request_id).toBe('req-1');
      expect(entry.ctx).toEqual({ type: 'text' });
    });

    it('child.child() herda e estende contexto', () => {
      const base = child({ tenant_id: 'ten-1', component: 'calendar' });
      const sub = base.child({ source_id: '55199' });
      const entry = sub.info('slot check');
      expect(entry.tenant_id).toBe('ten-1');
      expect(entry.component).toBe('calendar');
      expect(entry.source_id).toBe('55199');
    });

    it('child respeita minLevel', () => {
      setLevel('error');
      const reqLog = child({ tenant_id: 'ten-1' });
      const result = reqLog.info('should not appear');
      expect(result).toBeNull();
    });

    it('child emite JSON no stdout', () => {
      const reqLog = child({ tenant_id: 'ten-out' });
      reqLog.warn('alerta');
      expect(output.length).toBe(1);
      const parsed = JSON.parse(output[0]);
      expect(parsed.tenant_id).toBe('ten-out');
      expect(parsed.level).toBe('warn');
    });
  });

  describe('setLevel / getLevel', () => {
    it('muda nível', () => {
      setLevel('error');
      expect(getLevel()).toBe('error');
    });

    it('ignora nível inválido', () => {
      setLevel('info');
      setLevel('banana');
      expect(getLevel()).toBe('info');
    });
  });

  describe('LEVELS', () => {
    it('exporta 5 níveis na ordem correta', () => {
      expect(LEVELS).toEqual(['debug', 'info', 'warn', 'error', 'fatal']);
    });
  });
});
