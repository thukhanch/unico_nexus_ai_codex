const { loadTemplate, loadTenantConfig, flattenConfig, compilePrompt } = require('./node-compila-prompt');

describe('node-compila-prompt', () => {
  let template;

  beforeAll(() => {
    template = loadTemplate();
  });

  describe('loadTemplate', () => {
    it('carrega template com header do Agente Universal', () => {
      expect(template).toContain('# Agente Universal');
      expect(template).toContain('{{ profissional_nome }}');
    });
  });

  describe('loadTenantConfig', () => {
    it('carrega config do dr-joao-jose', () => {
      const config = loadTenantConfig('dr-joao-jose');
      expect(config.profissional_nome).toBe('Dr. João José');
      expect(config.profissional_especialidade).toBe('Ortopedista');
      expect(config.tenant_id).toBe('00000000-0000-0000-0000-000000000001');
    });

    it('carrega config da dra-maria-silva', () => {
      const config = loadTenantConfig('dra-maria-silva');
      expect(config.profissional_nome).toBe('Dra. Maria Silva');
      expect(config.profissional_especialidade).toBe('Dermatologista');
      expect(config.tenant_id).toBe('00000000-0000-0000-0000-000000000002');
    });

    it('parseia arrays corretamente', () => {
      const config = loadTenantConfig('dra-maria-silva');
      expect(Array.isArray(config.dias_atendimento)).toBe(true);
      expect(config.dias_atendimento).toContain('segunda');
      expect(config.dias_atendimento).toContain('quinta');
    });

    it('parseia objetos aninhados corretamente', () => {
      const config = loadTenantConfig('dra-maria-silva');
      expect(config.slots_manha.inicio).toBe('09:00');
      expect(config.slots_tarde.fim).toBe('18:00');
    });
  });

  describe('flattenConfig', () => {
    it('achata objetos aninhados com prefixo', () => {
      const flat = flattenConfig({ slots_manha: { inicio: '08:00', fim: '11:00' } });
      expect(flat.slots_manha_inicio).toBe('08:00');
      expect(flat.slots_manha_fim).toBe('11:00');
    });

    it('converte arrays em string separada por vírgula', () => {
      const flat = flattenConfig({ dias_atendimento: ['segunda', 'terça', 'quarta'] });
      expect(flat.dias_atendimento).toBe('segunda, terça, quarta');
    });

    it('converte null/undefined em string vazia', () => {
      const flat = flattenConfig({ campo: null });
      expect(flat.campo).toBe('');
    });
  });

  describe('compilePrompt', () => {
    it('substitui variáveis existentes', () => {
      const vars = {
        profissional_nome: 'Dr. Teste',
        profissional_especialidade: 'Cardiologista',
        endereco: 'Rua A, 123',
        telefone: '(11) 9999-9999',
        valor_particular: 'R$ 300',
        convenios: 'Unimed, Amil',
        horario_atendimento: 'Seg-Sex 8h-17h',
        duracao_consulta: '30 minutos',
      };
      const compiled = compilePrompt(template, vars);
      expect(compiled).toContain('Dr. Teste');
      expect(compiled).toContain('Cardiologista');
      expect(compiled).not.toContain('{{ profissional_nome }}');
    });

    it('variável ausente → substitui por string vazia', () => {
      const vars = { profissional_nome: 'Dr. Vazio' };
      const compiled = compilePrompt(template, vars);
      expect(compiled).toContain('Dr. Vazio');
      expect(compiled).not.toMatch(/\{\{\s*profissional_nome\s*\}\}/);
    });

    it('template sem variáveis → retorna inalterado', () => {
      const plain = 'Texto sem nenhuma variável aqui.';
      const compiled = compilePrompt(plain, { foo: 'bar' });
      expect(compiled).toBe(plain);
    });

    it('caracteres especiais no valor não quebram regex', () => {
      const mini = 'Olá {{ profissional_nome }}, endereço: {{ endereco }}';
      const vars = {
        profissional_nome: 'Dr. José (Filho)',
        endereco: 'Av. São Paulo, 1000 — 2º andar',
      };
      const compiled = compilePrompt(mini, vars);
      expect(compiled).toBe('Olá Dr. José (Filho), endereço: Av. São Paulo, 1000 — 2º andar');
    });

    it('data_hoje é injetável como variável normal', () => {
      const mini = 'Hoje é {{ data_hoje }}.';
      const vars = { data_hoje: '2026-05-29' };
      const compiled = compilePrompt(mini, vars);
      expect(compiled).toBe('Hoje é 2026-05-29.');
    });
  });

  describe('compilação multi-tenant end-to-end', () => {
    it('compila prompt completo para dr-joao-jose', () => {
      const config = loadTenantConfig('dr-joao-jose');
      const vars = flattenConfig(config);
      vars.data_hoje = '2026-05-29';
      vars.contexto = '';
      const compiled = compilePrompt(template, vars);
      expect(compiled).toContain('Dr. João José');
      expect(compiled).toContain('Ortopedista');
      expect(compiled).toContain('R$ 400');
      expect(compiled).not.toMatch(/\{\{\s*profissional_nome\s*\}\}/);
    });

    it('compila prompt completo para dra-maria-silva', () => {
      const config = loadTenantConfig('dra-maria-silva');
      const vars = flattenConfig(config);
      vars.data_hoje = '2026-05-29';
      vars.contexto = '';
      const compiled = compilePrompt(template, vars);
      expect(compiled).toContain('Dra. Maria Silva');
      expect(compiled).toContain('Dermatologista');
      expect(compiled).toContain('R$ 550');
      expect(compiled).not.toMatch(/\{\{\s*profissional_nome\s*\}\}/);
    });

    it('tenants diferentes geram prompts diferentes', () => {
      const configA = loadTenantConfig('dr-joao-jose');
      const configB = loadTenantConfig('dra-maria-silva');
      const varsA = { ...flattenConfig(configA), data_hoje: '2026-05-29', contexto: '' };
      const varsB = { ...flattenConfig(configB), data_hoje: '2026-05-29', contexto: '' };
      const compiledA = compilePrompt(template, varsA);
      const compiledB = compilePrompt(template, varsB);
      expect(compiledA).not.toBe(compiledB);
      expect(compiledA).toContain('Ortopedista');
      expect(compiledB).toContain('Dermatologista');
    });
  });
});
