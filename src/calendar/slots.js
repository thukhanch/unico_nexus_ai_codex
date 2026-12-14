/**
 * NODE: Calendar Slots Calculator
 * CAMADA: 4 (Google Calendar API)
 *
 * O QUE FAZ: Calcula slots disponíveis baseado em working_hours do tenant
 *            e eventos existentes no Google Calendar.
 * ENTRADA: tenantConfig (working_hours, slot_duration_min, doctor_name) + events[]
 * SAÍDA: { date, available_slots, total_available, message }
 *
 * EDGE CASES:
 *   - Nenhum evento → todos os slots disponíveis
 *   - Agenda lotada → available_slots = [], message = "Não há horários"
 *   - Evento parcial (30min num slot de 15) → marca 2 slots como busy
 *   - working_hours só manhã → não gera slots de tarde
 *   - working_hours só tarde → não gera slots de manhã
 *   - slot_duration_min ausente → default 15
 */

/**
 * Gera todos os slots de um período (manhã ou tarde).
 * @param {string[]} period - [start, end] ex: ["08:00", "12:00"]
 * @param {number} slotDuration - duração em minutos
 * @returns {string[]} - slots no formato "HH:MM"
 */
function generatePeriodSlots(period, slotDuration) {
  if (!period || !Array.isArray(period) || period.length < 2) return [];

  const [startH, startM] = period[0].split(':').map(Number);
  const [endH, endM] = period[1].split(':').map(Number);
  const startMin = startH * 60 + startM;
  const endMin = endH * 60 + endM;

  const slots = [];
  for (let t = startMin; t < endMin; t += slotDuration) {
    const h = Math.floor(t / 60);
    const m = t % 60;
    slots.push(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
  }
  return slots;
}

/**
 * Gera todos os slots do dia baseado na config do tenant.
 * @param {{ morning?: string[], afternoon?: string[] }} workingHours
 * @param {number} slotDuration - minutos por slot (default 15)
 * @returns {string[]}
 */
function generateAllSlots(workingHours, slotDuration = 15) {
  if (!workingHours || typeof workingHours !== 'object') return [];

  const morning = generatePeriodSlots(workingHours.morning, slotDuration);
  const afternoon = generatePeriodSlots(workingHours.afternoon, slotDuration);

  return [...morning, ...afternoon];
}

/**
 * Extrai horas e minutos de uma Date no timezone especificado.
 * @param {Date} date
 * @param {string} timezone - ex: "America/Sao_Paulo"
 * @returns {{ hours: number, minutes: number }}
 */
function getLocalTime(date, timezone) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hour: 'numeric',
    minute: 'numeric',
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const hours = parseInt(parts.find((p) => p.type === 'hour').value, 10);
  const minutes = parseInt(parts.find((p) => p.type === 'minute').value, 10);
  return { hours, minutes };
}

/**
 * Extrai slots ocupados a partir de eventos do Google Calendar.
 * @param {object[]} events - eventos com start.dateTime e end.dateTime
 * @param {number} slotDuration - minutos por slot
 * @param {string} [timezone='America/Sao_Paulo'] - timezone do tenant
 * @returns {Set<string>} - set de slots ocupados "HH:MM"
 */
function extractBusySlots(events, slotDuration = 15, timezone = 'America/Sao_Paulo') {
  const busySlots = new Set();

  if (!events || !Array.isArray(events)) return busySlots;

  for (const event of events) {
    const startStr = event.start?.dateTime || event.start?.date;
    const endStr = event.end?.dateTime || event.end?.date;

    if (!startStr || !endStr) continue;

    const start = new Date(startStr);
    const end = new Date(endStr);

    let current = new Date(start);
    while (current < end) {
      const { hours, minutes } = getLocalTime(current, timezone);
      const slotStr = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
      busySlots.add(slotStr);
      current = new Date(current.getTime() + slotDuration * 60 * 1000);
    }
  }

  return busySlots;
}

/**
 * Calcula slots disponíveis (lógica principal).
 * @param {object} params
 * @param {object} params.tenantConfig - { working_hours, slot_duration_min, doctor_name, timezone }
 * @param {object[]} params.events - eventos do Google Calendar
 * @param {string} params.date - data no formato YYYY-MM-DD
 * @param {number} [params.maxSlots=6] - máximo de slots retornados
 * @returns {{ date, available_slots, all_available_slots, total_available, doctor_name, message }}
 */
function calculateAvailableSlots({ tenantConfig, events, date, maxSlots = 6 }) {
  const workingHours =
    typeof tenantConfig.working_hours === 'string'
      ? JSON.parse(tenantConfig.working_hours)
      : tenantConfig.working_hours;

  const slotDuration = tenantConfig.slot_duration_min || 15;
  const doctorName = tenantConfig.doctor_name || 'o médico';
  const timezone = tenantConfig.timezone || 'America/Sao_Paulo';

  const allSlots = generateAllSlots(workingHours, slotDuration);
  const busySlots = extractBusySlots(events, slotDuration, timezone);
  const available = allSlots.filter((s) => !busySlots.has(s));
  const topSlots = available.slice(0, maxSlots);

  const message =
    topSlots.length > 0
      ? `Horários disponíveis para ${date}: ${topSlots.join(', ')}`
      : `Não há horários disponíveis para ${date}.`;

  return {
    date,
    available_slots: topSlots,
    all_available_slots: available,
    total_available: available.length,
    doctor_name: doctorName,
    message,
  };
}

module.exports = {
  generatePeriodSlots,
  generateAllSlots,
  extractBusySlots,
  calculateAvailableSlots,
  getLocalTime,
};
