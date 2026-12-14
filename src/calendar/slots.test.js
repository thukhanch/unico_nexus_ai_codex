/**
 * TESTES: Calendar Slots Calculator
 * CAMADA: 4 (Google Calendar API)
 *
 * Testa lógica de geração de slots, extração de busy e cálculo final.
 */

const {
  generatePeriodSlots,
  generateAllSlots,
  extractBusySlots,
  calculateAvailableSlots,
  getLocalTime,
} = require('./slots');

describe('getLocalTime', () => {
  it('converte UTC para America/Sao_Paulo corretamente', () => {
    // 15:00 UTC = 12:00 BRT (UTC-3)
    const date = new Date('2026-05-20T15:00:00Z');
    const { hours, minutes } = getLocalTime(date, 'America/Sao_Paulo');

    expect(hours).toBe(12);
    expect(minutes).toBe(0);
  });

  it('converte UTC para Europe/London corretamente (verão BST)', () => {
    // 13:00 UTC = 14:00 BST (UTC+1 no verão)
    const date = new Date('2026-06-20T13:00:00Z');
    const { hours, minutes } = getLocalTime(date, 'Europe/London');

    expect(hours).toBe(14);
    expect(minutes).toBe(0);
  });

  it('lida com minutos não-zero', () => {
    const date = new Date('2026-05-20T15:45:00Z');
    const { hours, minutes } = getLocalTime(date, 'America/Sao_Paulo');

    expect(hours).toBe(12);
    expect(minutes).toBe(45);
  });
});

describe('generatePeriodSlots', () => {
  it('gera slots de 15min entre 08:00 e 12:00 (16 slots)', () => {
    const slots = generatePeriodSlots(['08:00', '12:00'], 15);

    expect(slots).toHaveLength(16);
    expect(slots[0]).toBe('08:00');
    expect(slots[slots.length - 1]).toBe('11:45');
  });

  it('gera slots de 30min entre 14:00 e 18:00 (8 slots)', () => {
    const slots = generatePeriodSlots(['14:00', '18:00'], 30);

    expect(slots).toHaveLength(8);
    expect(slots[0]).toBe('14:00');
    expect(slots[slots.length - 1]).toBe('17:30');
  });

  it('retorna vazio se period null', () => {
    expect(generatePeriodSlots(null, 15)).toEqual([]);
  });

  it('retorna vazio se period incompleto', () => {
    expect(generatePeriodSlots(['08:00'], 15)).toEqual([]);
  });
});

describe('generateAllSlots', () => {
  it('gera manhã + tarde', () => {
    const wh = { morning: ['08:00', '12:00'], afternoon: ['14:00', '18:00'] };
    const slots = generateAllSlots(wh, 15);

    expect(slots).toHaveLength(32); // 16 manhã + 16 tarde
    expect(slots[0]).toBe('08:00');
    expect(slots[16]).toBe('14:00');
  });

  it('gera só manhã se afternoon ausente', () => {
    const wh = { morning: ['08:00', '12:00'] };
    const slots = generateAllSlots(wh, 15);

    expect(slots).toHaveLength(16);
    expect(slots[slots.length - 1]).toBe('11:45');
  });

  it('gera só tarde se morning ausente', () => {
    const wh = { afternoon: ['14:00', '18:00'] };
    const slots = generateAllSlots(wh, 15);

    expect(slots).toHaveLength(16);
    expect(slots[0]).toBe('14:00');
  });

  it('retorna vazio se workingHours null', () => {
    expect(generateAllSlots(null, 15)).toEqual([]);
  });

  it('usa default 15min se slotDuration omitido', () => {
    const wh = { morning: ['08:00', '09:00'] };
    const slots = generateAllSlots(wh);

    expect(slots).toHaveLength(4); // 08:00, 08:15, 08:30, 08:45
  });
});

describe('extractBusySlots', () => {
  it('marca slots ocupados por evento de 1h (4 slots de 15min)', () => {
    const events = [
      {
        start: { dateTime: '2026-05-20T09:00:00-03:00' },
        end: { dateTime: '2026-05-20T10:00:00-03:00' },
      },
    ];

    const busy = extractBusySlots(events, 15);

    expect(busy.has('09:00')).toBe(true);
    expect(busy.has('09:15')).toBe(true);
    expect(busy.has('09:30')).toBe(true);
    expect(busy.has('09:45')).toBe(true);
    expect(busy.has('10:00')).toBe(false);
  });

  it('marca múltiplos eventos', () => {
    const events = [
      { start: { dateTime: '2026-05-20T08:00:00-03:00' }, end: { dateTime: '2026-05-20T08:30:00-03:00' } },
      { start: { dateTime: '2026-05-20T14:00:00-03:00' }, end: { dateTime: '2026-05-20T14:15:00-03:00' } },
    ];

    const busy = extractBusySlots(events, 15);

    expect(busy.has('08:00')).toBe(true);
    expect(busy.has('08:15')).toBe(true);
    expect(busy.has('14:00')).toBe(true);
    expect(busy.size).toBe(3);
  });

  it('retorna vazio se events null', () => {
    const busy = extractBusySlots(null, 15);
    expect(busy.size).toBe(0);
  });

  it('retorna vazio se events vazio', () => {
    const busy = extractBusySlots([], 15);
    expect(busy.size).toBe(0);
  });

  it('ignora evento sem dateTime', () => {
    const events = [{ start: {}, end: {} }];
    const busy = extractBusySlots(events, 15);
    expect(busy.size).toBe(0);
  });

  it('usa timezone do tenant para extrair horas (não UTC do runtime)', () => {
    // Evento às 09:00 BRT (= 12:00 UTC)
    // Se o código usasse getHours() sem timezone, em UTC daria 12:00
    const events = [
      {
        start: { dateTime: '2026-05-20T09:00:00-03:00' },
        end: { dateTime: '2026-05-20T09:30:00-03:00' },
      },
    ];

    const busy = extractBusySlots(events, 15, 'America/Sao_Paulo');

    expect(busy.has('09:00')).toBe(true);
    expect(busy.has('09:15')).toBe(true);
    // Não deve ter 12:00 (que seria o resultado com UTC)
    expect(busy.has('12:00')).toBe(false);
    expect(busy.has('12:15')).toBe(false);
  });

  it('funciona com timezone diferente (Europe/London no horário de verão)', () => {
    // 14:00 BST = 13:00 UTC
    const events = [
      {
        start: { dateTime: '2026-06-20T14:00:00+01:00' },
        end: { dateTime: '2026-06-20T14:30:00+01:00' },
      },
    ];

    const busy = extractBusySlots(events, 15, 'Europe/London');

    expect(busy.has('14:00')).toBe(true);
    expect(busy.has('14:15')).toBe(true);
    expect(busy.has('13:00')).toBe(false); // UTC interpretation
  });

  it('default timezone é America/Sao_Paulo', () => {
    const events = [
      {
        start: { dateTime: '2026-05-20T10:00:00-03:00' },
        end: { dateTime: '2026-05-20T10:15:00-03:00' },
      },
    ];

    // Sem passar timezone explícito
    const busy = extractBusySlots(events, 15);

    expect(busy.has('10:00')).toBe(true);
  });
});

describe('calculateAvailableSlots', () => {
  const baseTenantConfig = {
    working_hours: { morning: ['08:00', '12:00'], afternoon: ['14:00', '18:00'] },
    slot_duration_min: 15,
    doctor_name: 'Dr. Silva',
  };

  it('retorna todos os slots se nenhum evento', () => {
    const result = calculateAvailableSlots({
      tenantConfig: baseTenantConfig,
      events: [],
      date: '2026-05-20',
    });

    expect(result.total_available).toBe(32);
    expect(result.available_slots).toHaveLength(6); // maxSlots default
    expect(result.doctor_name).toBe('Dr. Silva');
    expect(result.message).toContain('Horários disponíveis');
  });

  it('remove slots ocupados', () => {
    const events = [
      {
        start: { dateTime: '2026-05-20T08:00:00-03:00' },
        end: { dateTime: '2026-05-20T09:00:00-03:00' },
      },
    ];

    const result = calculateAvailableSlots({
      tenantConfig: baseTenantConfig,
      events,
      date: '2026-05-20',
    });

    expect(result.total_available).toBe(28); // 32 - 4
    expect(result.available_slots[0]).toBe('09:00'); // primeiro livre
  });

  it('retorna mensagem de indisponível se agenda lotada', () => {
    // Criar eventos que cobrem todo o dia
    const events = [
      { start: { dateTime: '2026-05-20T08:00:00-03:00' }, end: { dateTime: '2026-05-20T12:00:00-03:00' } },
      { start: { dateTime: '2026-05-20T14:00:00-03:00' }, end: { dateTime: '2026-05-20T18:00:00-03:00' } },
    ];

    const result = calculateAvailableSlots({
      tenantConfig: baseTenantConfig,
      events,
      date: '2026-05-20',
    });

    expect(result.total_available).toBe(0);
    expect(result.available_slots).toEqual([]);
    expect(result.message).toContain('Não há horários');
  });

  it('aceita working_hours como string JSON', () => {
    const config = {
      ...baseTenantConfig,
      working_hours: JSON.stringify(baseTenantConfig.working_hours),
    };

    const result = calculateAvailableSlots({
      tenantConfig: config,
      events: [],
      date: '2026-05-20',
    });

    expect(result.total_available).toBe(32);
  });

  it('usa default 15min se slot_duration_min ausente', () => {
    const config = { working_hours: { morning: ['08:00', '09:00'] }, doctor_name: 'Dr. X' };

    const result = calculateAvailableSlots({
      tenantConfig: config,
      events: [],
      date: '2026-05-20',
    });

    expect(result.total_available).toBe(4);
  });

  it('usa "o médico" se doctor_name ausente', () => {
    const config = { working_hours: { morning: ['08:00', '09:00'] } };

    const result = calculateAvailableSlots({
      tenantConfig: config,
      events: [],
      date: '2026-05-20',
    });

    expect(result.doctor_name).toBe('o médico');
  });

  it('respeita maxSlots customizado', () => {
    const result = calculateAvailableSlots({
      tenantConfig: baseTenantConfig,
      events: [],
      date: '2026-05-20',
      maxSlots: 3,
    });

    expect(result.available_slots).toHaveLength(3);
    expect(result.total_available).toBe(32); // total não muda
  });

  it('usa timezone do tenant para calcular busy slots corretamente', () => {
    const config = {
      ...baseTenantConfig,
      timezone: 'America/Sao_Paulo',
    };

    // Evento às 08:00 BRT (11:00 UTC)
    const events = [
      {
        start: { dateTime: '2026-05-20T08:00:00-03:00' },
        end: { dateTime: '2026-05-20T08:30:00-03:00' },
      },
    ];

    const result = calculateAvailableSlots({
      tenantConfig: config,
      events,
      date: '2026-05-20',
    });

    // 08:00 e 08:15 devem estar ocupados (não 11:00/11:15)
    expect(result.total_available).toBe(30); // 32 - 2
    expect(result.available_slots[0]).toBe('08:30');
  });

  it('usa America/Sao_Paulo como default se timezone ausente', () => {
    const events = [
      {
        start: { dateTime: '2026-05-20T09:00:00-03:00' },
        end: { dateTime: '2026-05-20T09:15:00-03:00' },
      },
    ];

    const result = calculateAvailableSlots({
      tenantConfig: baseTenantConfig, // sem timezone
      events,
      date: '2026-05-20',
    });

    expect(result.total_available).toBe(31); // 32 - 1
  });
});
