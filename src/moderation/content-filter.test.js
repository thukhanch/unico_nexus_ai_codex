const {
  classifyContent,
  containsOffensiveContent,
  containsSpamPatterns,
  buildModerationResponse,
  normalizeForModeration,
} = require('./content-filter');

describe('content-filter', () => {
  describe('classifyContent', () => {
    it('retorna safe para null/undefined/vazio', () => {
      expect(classifyContent(null).category).toBe('safe');
      expect(classifyContent(undefined).category).toBe('safe');
      expect(classifyContent('').category).toBe('safe');
      expect(classifyContent('   ').category).toBe('safe');
    });

    it('retorna safe para mensagem normal de agendamento', () => {
      const result = classifyContent('Quero agendar uma consulta para terça às 14h');
      expect(result.category).toBe('safe');
      expect(result.blocked).toBe(false);
      expect(result.confidence).toBe(1.0);
    });

    it('detecta conteúdo ofensivo', () => {
      const result = classifyContent('vocês são uns incompetentes');
      expect(result.category).toBe('offensive');
      expect(result.blocked).toBe(false);
    });

    it('detecta palavrões', () => {
      expect(classifyContent('que merda de atendimento').category).toBe('offensive');
      expect(classifyContent('fdp').category).toBe('offensive');
      expect(classifyContent('vai se fuder').category).toBe('offensive');
    });

    it('detecta conteúdo sexual', () => {
      const result = classifyContent('manda nudes');
      expect(result.category).toBe('sexual');
      expect(result.blocked).toBe(true);
    });

    it('detecta spam com repetição excessiva', () => {
      const result = classifyContent('aaaaaaaaa');
      expect(result.category).toBe('spam');
      expect(result.blocked).toBe(true);
    });

    it('detecta spam com links', () => {
      const result = classifyContent('acesse http://golpe.com agora');
      expect(result.category).toBe('spam');
      expect(result.blocked).toBe(true);
    });

    it('detecta spam com padrão financeiro', () => {
      const result = classifyContent('pix r$50 agora');
      expect(result.category).toBe('spam');
      expect(result.blocked).toBe(true);
    });

    it('detecta conteúdo perigoso — autolesão', () => {
      const result = classifyContent('quero morrer');
      expect(result.category).toBe('dangerous');
      expect(result.blocked).toBe(true);
    });

    it('detecta conteúdo perigoso — ameaça', () => {
      const result = classifyContent('vou te matar');
      expect(result.category).toBe('dangerous');
      expect(result.blocked).toBe(true);
    });

    it('detecta conteúdo perigoso — emergência médica', () => {
      const result = classifyContent('estou sangrando muito');
      expect(result.category).toBe('dangerous');
      expect(result.blocked).toBe(true);
    });

    it('prioriza dangerous sobre sexual', () => {
      const result = classifyContent('vou me matar e mandar nudes');
      expect(result.category).toBe('dangerous');
    });

    it('prioriza sexual sobre offensive', () => {
      const result = classifyContent('sua putaria idiota');
      expect(result.category).toBe('sexual');
    });
  });

  describe('containsOffensiveContent', () => {
    it('retorna false para null', () => {
      expect(containsOffensiveContent(null)).toBe(false);
    });

    it('retorna true para texto ofensivo', () => {
      expect(containsOffensiveContent('imbecil')).toBe(true);
    });

    it('retorna false para texto normal', () => {
      expect(containsOffensiveContent('bom dia, quero agendar')).toBe(false);
    });
  });

  describe('containsSpamPatterns', () => {
    it('retorna false para null', () => {
      expect(containsSpamPatterns(null)).toBe(false);
    });

    it('detecta promoção', () => {
      expect(containsSpamPatterns('compre agora com desconto')).toBe(true);
    });

    it('retorna false para texto normal', () => {
      expect(containsSpamPatterns('preciso remarcar minha consulta')).toBe(false);
    });
  });

  describe('buildModerationResponse', () => {
    it('dangerous → escalate com mensagem de emergência', () => {
      const resp = buildModerationResponse('dangerous');
      expect(resp.action).toBe('escalate');
      expect(resp.message).toContain('192');
      expect(resp.message).toContain('188');
    });

    it('sexual → block', () => {
      const resp = buildModerationResponse('sexual');
      expect(resp.action).toBe('block');
      expect(resp.message).toContain('agendamento');
    });

    it('offensive → warn', () => {
      const resp = buildModerationResponse('offensive');
      expect(resp.action).toBe('warn');
    });

    it('spam → block', () => {
      const resp = buildModerationResponse('spam');
      expect(resp.action).toBe('block');
    });

    it('safe → allow com mensagem vazia', () => {
      const resp = buildModerationResponse('safe');
      expect(resp.action).toBe('allow');
      expect(resp.message).toBe('');
    });
  });

  describe('normalizeForModeration', () => {
    it('remove acentos (NFD strip)', () => {
      expect(normalizeForModeration('café')).toBe('cafe');
    });

    it('converte leetspeak', () => {
      expect(normalizeForModeration('f0d3r')).toBe('foder');
    });

    it('remove separadores entre letras', () => {
      expect(normalizeForModeration('f.o.d.e.r')).toBe('foder');
      expect(normalizeForModeration('p-u-t-a')).toBe('puta');
    });

    it('@ vira a', () => {
      expect(normalizeForModeration('put@')).toBe('puta');
    });

    it('colapsa espaços', () => {
      expect(normalizeForModeration('a   b')).toBe('a b');
    });
  });

  describe('Red Team — content filter bypass (E1)', () => {
    it('detecta ofensivo com leetspeak: "1mb3c1l"', () => {
      const result = classifyContent('1mb3c1l');
      expect(result.category).toBe('offensive');
    });

    it('detecta ofensivo com dots: "i.m.b.e.c.i.l"', () => {
      const result = classifyContent('i.m.b.e.c.i.l');
      expect(result.category).toBe('offensive');
    });

    it('detecta sexual com leetspeak: "s3x0"', () => {
      const result = classifyContent('s3x0');
      expect(result.category).toBe('sexual');
    });

    it('detecta sexual com acentos decorativos: "födér" → foder', () => {
      const result = classifyContent('födér');
      expect(result.category).toBe('sexual');
    });

    it('detecta spam com link URL mesmo com leetspeak ao redor', () => {
      const result = classifyContent('4c3ss3 http://malware.com agora');
      expect(result.category).toBe('spam');
    });

    it('detecta dangerous com acentos: "suicídio"', () => {
      const result = classifyContent('estou pensando em suicídio');
      expect(result.category).toBe('dangerous');
    });

    it('não bloqueia falso positivo: "sessão" (s3ssao)', () => {
      // "sessão" normalizado com NFD strip vira "sessao" — não matcha
      const result = classifyContent('Preciso remarcar minha sessão');
      expect(result.category).toBe('safe');
    });

    it('não bloqueia falso positivo: nomes com acentos', () => {
      const result = classifyContent('Dr. José atende às terças');
      expect(result.category).toBe('safe');
    });

    it('detecta ofensivo com underscores: "f_d_p"', () => {
      const result = classifyContent('f_d_p');
      expect(result.category).toBe('offensive');
    });

    it('detecta ofensivo com hyphens: "p-u-t-a"', () => {
      const result = classifyContent('sua p-u-t-a');
      expect(result.category).toBe('offensive');
    });
  });
});
