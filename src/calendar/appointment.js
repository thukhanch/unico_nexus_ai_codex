/**
 * NODE: Appointment Formatter
 * CAMADA: 4 (Google Calendar API)
 *
 * O QUE FAZ: Valida dados do agendamento e formata mensagem de confirmação.
 * ENTRADA: input (date, time, patient_name, complaint, insurance, phone) + tenantConfig
 * SAÍDA: { success, message, time_end }
 *
 * EDGE CASES:
 *   - time inválido → erro
 *   - patient_name vazio → erro
 *   - slot_duration_min ausente → default 15
 *   - horário 23:45 + 15min → 00:00 (edge midnight)
 */

const REQUIRED_FIELDS = ['date', 'time', 'patient_name', 'complaint', 'insurance', 'phone'];

/**
 * Valida os campos obrigatórios do agendamento.
 * @param {object} input - dados do agendamento
 * @returns {{ valid: boolean, missing: string[] }}
 */
function validateAppointmentInput(input) {
  if (!input || typeof input !== 'object') {
    return { valid: false, missing: REQUIRED_FIELDS };
  }

  const missing = REQUIRED_FIELDS.filter(f => !input[f] || String(input[f]).trim() === '');
  return { valid: missing.length === 0, missing };
}

/**
 * Calcula horário de fim baseado no início + duração.
 * @param {string} time - "HH:MM"
 * @param {number} durationMin - duração em minutos
 * @returns {string} - "HH:MM"
 */
function calculateEndTime(time, durationMin = 15) {
  if (!time || !time.includes(':')) return '';

  const [h, m] = time.split(':').map(Number);
  if (isNaN(h) || isNaN(m)) return '';

  const totalMin = h * 60 + m + durationMin;
  const endH = Math.floor(totalMin / 60) % 24;
  const endM = totalMin % 60;

  return `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`;
}

/**
 * Formata mensagem de confirmação do agendamento.
 * @param {object} params
 * @param {object} params.input - dados do agendamento
 * @param {object} params.tenantConfig - { slot_duration_min, doctor_name }
 * @param {string} [params.eventId] - ID do evento criado no Calendar
 * @returns {{ success: boolean, message: string, time_end: string, event_id: string }}
 */
function formatConfirmation({ input, tenantConfig, eventId = 'created' }) {
  const validation = validateAppointmentInput(input);
  if (!validation.valid) {
    return {
      success: false,
      message: `Dados incompletos. Faltam: ${validation.missing.join(', ')}`,
      time_end: '',
      event_id: ''
    };
  }

  const slotDuration = tenantConfig?.slot_duration_min || 15;
  const doctorName = tenantConfig?.doctor_name || 'o médico';
  const timeEnd = calculateEndTime(input.time, slotDuration);

  const message = [
    'Consulta agendada com sucesso! ✅',
    '',
    `Paciente: ${input.patient_name}`,
    `Data: ${input.date}`,
    `Horário: ${input.time} - ${timeEnd}`,
    `Convênio: ${input.insurance}`,
    `Local: Consultório ${doctorName}`
  ].join('\n');

  return {
    success: true,
    message,
    time_end: timeEnd,
    event_id: eventId
  };
}

module.exports = {
  validateAppointmentInput,
  calculateEndTime,
  formatConfirmation,
  REQUIRED_FIELDS
};
