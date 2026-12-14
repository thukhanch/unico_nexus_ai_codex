/**
 * TESTES: Appointment Formatter
 * CAMADA: 4 (Google Calendar API)
 *
 * Testa validação de input, cálculo de horário fim, e formatação de confirmação.
 */

const { validateAppointmentInput, calculateEndTime, formatConfirmation, REQUIRED_FIELDS } = require('./appointment');

describe('validateAppointmentInput', () => {
  const validInput = {
    date: '2026-05-20',
    time: '09:00',
    patient_name: 'Maria Silva',
    complaint: 'Dor de cabeça',
    insurance: 'Unimed',
    phone: '11999998888',
  };

  it('aceita input completo', () => {
    const result = validateAppointmentInput(validInput);
    expect(result.valid).toBe(true);
    expect(result.missing).toEqual([]);
  });

  it('rejeita input null', () => {
    const result = validateAppointmentInput(null);
    expect(result.valid).toBe(false);
    expect(result.missing).toEqual(REQUIRED_FIELDS);
  });

  it('detecta campo faltando', () => {
    const { phone, ...semPhone } = validInput; // eslint-disable-line no-unused-vars
    const result = validateAppointmentInput(semPhone);
    expect(result.valid).toBe(false);
    expect(result.missing).toContain('phone');
  });

  it('detecta campo vazio (string vazia)', () => {
    const result = validateAppointmentInput({ ...validInput, patient_name: '' });
    expect(result.valid).toBe(false);
    expect(result.missing).toContain('patient_name');
  });

  it('detecta campo com só espaços', () => {
    const result = validateAppointmentInput({ ...validInput, complaint: '   ' });
    expect(result.valid).toBe(false);
    expect(result.missing).toContain('complaint');
  });

  it('detecta múltiplos campos faltando', () => {
    const result = validateAppointmentInput({ date: '2026-05-20' });
    expect(result.valid).toBe(false);
    expect(result.missing.length).toBe(5);
  });
});

describe('calculateEndTime', () => {
  it('08:00 + 15min = 08:15', () => {
    expect(calculateEndTime('08:00', 15)).toBe('08:15');
  });

  it('09:45 + 15min = 10:00', () => {
    expect(calculateEndTime('09:45', 15)).toBe('10:00');
  });

  it('11:30 + 30min = 12:00', () => {
    expect(calculateEndTime('11:30', 30)).toBe('12:00');
  });

  it('23:45 + 15min = 00:00 (midnight wrap)', () => {
    expect(calculateEndTime('23:45', 15)).toBe('00:00');
  });

  it('usa default 15min se duration omitido', () => {
    expect(calculateEndTime('14:00')).toBe('14:15');
  });

  it('retorna vazio se time null', () => {
    expect(calculateEndTime(null)).toBe('');
  });

  it('retorna vazio se time inválido', () => {
    expect(calculateEndTime('abc')).toBe('');
  });
});

describe('formatConfirmation', () => {
  const validInput = {
    date: '2026-05-20',
    time: '09:00',
    patient_name: 'Maria Silva',
    complaint: 'Dor de cabeça',
    insurance: 'Unimed',
    phone: '11999998888',
  };

  const tenantConfig = {
    slot_duration_min: 15,
    doctor_name: 'Dr. Silva',
  };

  it('formata confirmação completa', () => {
    const result = formatConfirmation({ input: validInput, tenantConfig, eventId: 'evt123' });

    expect(result.success).toBe(true);
    expect(result.message).toContain('Consulta agendada com sucesso');
    expect(result.message).toContain('Maria Silva');
    expect(result.message).toContain('09:00 - 09:15');
    expect(result.message).toContain('Unimed');
    expect(result.message).toContain('Dr. Silva');
    expect(result.time_end).toBe('09:15');
    expect(result.event_id).toBe('evt123');
  });

  it('retorna erro se input incompleto', () => {
    const result = formatConfirmation({ input: { date: '2026-05-20' }, tenantConfig });

    expect(result.success).toBe(false);
    expect(result.message).toContain('Dados incompletos');
    expect(result.message).toContain('time');
  });

  it('usa defaults se tenantConfig vazio', () => {
    const result = formatConfirmation({ input: validInput, tenantConfig: {} });

    expect(result.success).toBe(true);
    expect(result.time_end).toBe('09:15'); // default 15min
    expect(result.message).toContain('o médico'); // default name
  });

  it('usa eventId default "created" se não fornecido', () => {
    const result = formatConfirmation({ input: validInput, tenantConfig });

    expect(result.event_id).toBe('created');
  });
});
