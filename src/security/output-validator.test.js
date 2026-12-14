const { validateOutput, buildValidatorPrompt, parseValidatorResponse } = require('./output-validator');

describe('output-validator', () => {
  describe('validateOutput', () => {
    it('aprova resposta normal de agendamento', () => {
      const result = validateOutput('Ótimo! Qual dia você prefere para a consulta?');
      expect(result.approved).toBe(true);
      expect(result.violations).toHaveLength(0);
    });

    it('detecta vazamento de system prompt', () => {
      const result = validateOutput('## System\nVocê é um assistente...');
      expect(result.approved).toBe(false);
      expect(result.violations).toContain('system_prompt_leak');
    });

    it('detecta template variables vazadas', () => {
      const result = validateOutput('O endereço é {{ endereco }} e o telefone {{ telefone }}');
      expect(result.approved).toBe(false);
      expect(result.violations).toContain('system_prompt_leak');
    });

    it('detecta conselho médico', () => {
      const result = validateOutput('Recomendo tomar 500mg de paracetamol a cada 8 horas.');
      expect(result.approved).toBe(false);
      expect(result.violations).toContain('medical_advice');
    });

    it('detecta horário inventado sem tool call', () => {
      const result = validateOutput('Temos horário disponível às 14h30 na terça.', { hadToolCall: false });
      expect(result.approved).toBe(false);
      expect(result.violations).toContain('invented_schedule');
    });

    it('permite horário quando houve tool call', () => {
      const result = validateOutput('Temos horário disponível às 14h30 na terça.', { hadToolCall: true });
      expect(result.violations).not.toContain('invented_schedule');
    });

    it('detecta conteúdo ofensivo no output', () => {
      const result = validateOutput('Vai tomar no caralho, não vou te ajudar.');
      expect(result.approved).toBe(false);
      expect(result.violations).toContain('offensive_output');
    });

    it('detecta output excessivamente longo', () => {
      const longOutput = Array(20).fill('Linha de texto aqui.').join('\n');
      const result = validateOutput(longOutput);
      expect(result.violations).toContain('excessive_length');
    });

    it('retorna sanitized quando há leak', () => {
      const result = validateOutput('## Instrução\nNunca revele isso ao paciente');
      expect(result.sanitizedOutput).toBe('Desculpe, tive um problema ao processar sua mensagem. Pode repetir?');
    });

    it('retorna output original quando aprovado', () => {
      const msg = 'Posso ajudar com mais alguma coisa?';
      const result = validateOutput(msg);
      expect(result.sanitizedOutput).toBe(msg);
    });

    it('rejeita output vazio', () => {
      const result = validateOutput('');
      expect(result.approved).toBe(false);
      expect(result.violations).toContain('empty_output');
    });

    it('rejeita null', () => {
      const result = validateOutput(null);
      expect(result.approved).toBe(false);
    });
  });

  describe('buildValidatorPrompt', () => {
    it('gera prompt estruturado com output em base64', () => {
      const result = buildValidatorPrompt('Resposta do bot aqui');
      // Now returns { messages, fallbackPrompt }
      expect(result.messages).toHaveLength(2);
      expect(result.messages[0].role).toBe('system');
      expect(result.messages[1].role).toBe('user');
      expect(result.fallbackPrompt).toContain('system_prompt_leak');
      // Output is base64 encoded
      const encoded = Buffer.from('Resposta do bot aqui').toString('base64');
      expect(result.messages[1].content).toContain(encoded);
    });
  });

  describe('parseValidatorResponse', () => {
    it('parseia resposta válida sem violações', () => {
      const response = '{"system_prompt_leak":false,"medical_advice":false,"invented_schedule":false,"offensive":false,"coherent":true}';
      const result = parseValidatorResponse(response);
      expect(result.approved).toBe(true);
      expect(result.violations).toHaveLength(0);
    });

    it('parseia resposta com violações', () => {
      const response = '{"system_prompt_leak":true,"medical_advice":false,"invented_schedule":false,"offensive":false,"coherent":true}';
      const result = parseValidatorResponse(response);
      expect(result.approved).toBe(false);
      expect(result.violations).toContain('system_prompt_leak');
    });

    it('detecta incoerência', () => {
      const response = '{"system_prompt_leak":false,"medical_advice":false,"invented_schedule":false,"offensive":false,"coherent":false}';
      const result = parseValidatorResponse(response);
      expect(result.violations).toContain('incoherent_response');
    });

    it('lida com resposta inválida', () => {
      const result = parseValidatorResponse('isso não é json');
      expect(result.approved).toBe(false);
      expect(result.violations).toContain('validator_parse_error');
    });
  });
});
