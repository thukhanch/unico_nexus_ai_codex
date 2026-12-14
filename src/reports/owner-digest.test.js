const { buildDailyDigest, formatTelegramMessage, buildTelegramSendUrl } = require('./owner-digest');

describe('reports/owner-digest', () => {
  describe('buildDailyDigest', () => {
    it('monta digest com stats completas', () => {
      const stats = {
        total_messages: 45,
        total_appointments: 8,
        appointments_confirmed: 6,
        appointments_cancelled: 2,
        escalations: 1,
        moderation_blocks: 3,
        avg_response_time_ms: 2500,
        top_complaints: ['dor no joelho', 'dor nas costas'],
      };
      const digest = buildDailyDigest('tenant-001', stats);
      expect(digest.tenant_id).toBe('tenant-001');
      expect(digest.total_messages).toBe(45);
      expect(digest.total_appointments).toBe(8);
      expect(digest.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });

    it('retorna zeros quando stats é null', () => {
      const digest = buildDailyDigest('tenant-001', null);
      expect(digest.total_messages).toBe(0);
      expect(digest.total_appointments).toBe(0);
      expect(digest.escalations).toBe(0);
    });

    it('retorna zeros quando stats é vazio', () => {
      const digest = buildDailyDigest('tenant-001', {});
      expect(digest.total_messages).toBe(0);
      expect(digest.avg_response_time_ms).toBeNull();
    });
  });

  describe('formatTelegramMessage', () => {
    it('formata dia normal com dados', () => {
      const digest = buildDailyDigest('t1', {
        total_messages: 30,
        total_appointments: 5,
        appointments_confirmed: 4,
        appointments_cancelled: 1,
        escalations: 0,
        moderation_blocks: 0,
        avg_response_time_ms: 1800,
      });
      const msg = formatTelegramMessage(digest);
      expect(msg).toContain('Relatório do dia');
      expect(msg).toContain('💬 Mensagens recebidas: 30');
      expect(msg).toContain('📅 Agendamentos: 5');
      expect(msg).toContain('✅ Confirmados: 4');
      expect(msg).toContain('❌ Cancelados: 1');
      expect(msg).toContain('1.8s');
      expect(msg).not.toContain('Escalações');
    });

    it('formata dia vazio como tranquilo', () => {
      const digest = buildDailyDigest('t1', {});
      const msg = formatTelegramMessage(digest);
      expect(msg).toContain('Dia tranquilo');
    });

    it('inclui escalações quando > 0', () => {
      const digest = buildDailyDigest('t1', { total_messages: 10, total_appointments: 1, escalations: 2 });
      const msg = formatTelegramMessage(digest);
      expect(msg).toContain('🚨 Escalações: 2');
    });

    it('inclui top complaints', () => {
      const digest = buildDailyDigest('t1', {
        total_messages: 5,
        total_appointments: 1,
        top_complaints: ['dor lombar', 'tendinite', 'artrose'],
      });
      const msg = formatTelegramMessage(digest);
      expect(msg).toContain('dor lombar');
      expect(msg).toContain('tendinite');
    });

    it('retorna mensagem segura para digest null', () => {
      const msg = formatTelegramMessage(null);
      expect(msg).toContain('Sem dados');
    });
  });

  describe('buildTelegramSendUrl', () => {
    it('monta URL correta', () => {
      const url = buildTelegramSendUrl('123:ABC', '456');
      expect(url).toBe('https://api.telegram.org/bot123:ABC/sendMessage?chat_id=456&parse_mode=Markdown');
    });
  });
});
