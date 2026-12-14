import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const NOW = '2026-12-08T15:00:00.000Z';

class FakeCalendar {
  constructor() {
    this.events = new Map();
    this.createCalls = [];
    this.failAfterCreateOnce = false;
  }

  create(input) {
    this.createCalls.push(input.operationId);
    const existing = [...this.events.values()].find(
      (event) => event.operationId === input.operationId,
    );
    if (existing) return { ...existing };

    const conflict = [...this.events.values()].find(
      (event) =>
        event.calendarId === input.calendarId &&
        event.status === 'confirmed' &&
        event.start === input.start,
    );
    if (conflict) throw new Error('calendar_conflict');

    const event = {
      id: `event-${input.operationId}`,
      operationId: input.operationId,
      calendarId: input.calendarId,
      customerPhone: input.customerPhone,
      serviceId: input.serviceId,
      start: input.start,
      status: 'confirmed',
    };
    this.events.set(event.id, event);

    if (this.failAfterCreateOnce) {
      this.failAfterCreateOnce = false;
      throw new Error('calendar_timeout_after_create');
    }
    return { ...event };
  }

  findByOperation(operationId) {
    const event = [...this.events.values()].find(
      (candidate) => candidate.operationId === operationId,
    );
    return event ? { ...event } : null;
  }

  cancel(eventId) {
    const event = this.events.get(eventId);
    if (!event) throw new Error('calendar_event_not_found');
    event.status = 'cancelled';
    return { ...event };
  }

  reschedule(eventId, start) {
    const event = this.events.get(eventId);
    if (!event) throw new Error('calendar_event_not_found');
    const conflict = [...this.events.values()].find(
      (candidate) =>
        candidate.id !== eventId &&
        candidate.calendarId === event.calendarId &&
        candidate.status === 'confirmed' &&
        candidate.start === start,
    );
    if (conflict) throw new Error('calendar_conflict');
    event.start = start;
    return { ...event };
  }
}

class FakeEvolution {
  constructor() {
    this.sent = [];
    this.failNext = false;
  }

  send(destination, text) {
    if (this.failNext) {
      this.failNext = false;
      throw new Error('evolution_send_failed');
    }
    const receipt = {
      id: `wa-${this.sent.length + 1}`,
      destination,
      text,
      status: 'accepted',
    };
    this.sent.push(receipt);
    return { ...receipt };
  }
}

class FakeEmail {
  constructor() {
    this.sent = [];
    this.failNext = false;
  }

  send(destination, subject, text) {
    if (this.failNext) {
      this.failNext = false;
      throw new Error('email_send_failed');
    }
    const receipt = {
      id: `email-${this.sent.length + 1}`,
      destination,
      subject,
      text,
      status: 'accepted',
    };
    this.sent.push(receipt);
    return { ...receipt };
  }
}

class DomainApi {
  constructor({ calendar, evolution, email }) {
    this.calendar = calendar;
    this.evolution = evolution;
    this.email = email;
    this.messages = new Map();
    this.reservations = new Map();
    this.operations = new Map();
    this.outbox = [];
    this.humanMode = new Set();
    this.tenantConfig = new Map();
    this.sequence = 0;
    this.failSummaryOnce = false;
  }

  configureTenant(tenantId, config) {
    this.tenantConfig.set(tenantId, {
      calendarId: `calendar-${tenantId}`,
      professionalPhone: `55119990000${tenantId.slice(-1)}`,
      professionalEmail: `${tenantId}@example.test`,
      ...config,
    });
  }

  ingestMessage({ tenantId, externalMessageId, fromMe = false, phone, text }) {
    if (fromMe) return { status: 'ignored', reason: 'from_me' };
    if (!externalMessageId || !phone || !text) {
      return { status: 'ignored', reason: 'invalid_message' };
    }

    const key = `${tenantId}:${externalMessageId}`;
    const previous = this.messages.get(key);
    if (previous) return { status: 'duplicate', message: { ...previous } };

    const message = {
      id: `message-${this.messages.size + 1}`,
      tenantId,
      externalMessageId,
      phone: normalizePhone(phone),
      text,
      status: 'pending',
    };
    this.messages.set(key, message);
    return { status: 'accepted', message: { ...message } };
  }

  claimBatch(tenantId, phone) {
    const normalizedPhone = normalizePhone(phone);
    return [...this.messages.values()]
      .filter(
        (message) =>
          message.tenantId === tenantId &&
          message.phone === normalizedPhone &&
          message.status === 'pending',
      )
      .sort((left, right) => left.id.localeCompare(right.id))
      .map((message) => {
        message.status = 'processing';
        return { ...message };
      });
  }

  executeCommand({ tenantId, phone, operationId, command }) {
    const existing = this.operations.get(operationId);
    if (existing) return clone(existing.result);

    if (this.humanMode.has(`${tenantId}:${normalizePhone(phone)}`)) {
      return this.saveOperation(operationId, {
        status: 'human_mode',
        messages: [],
      });
    }

    let result;
    switch (command.intent) {
      case 'information':
        result = {
          status: 'completed',
          messages: [command.text ?? 'Informação disponível.'],
        };
        break;
      case 'create_reservation':
        result = this.createReservation({
          tenantId,
          phone,
          operationId,
          serviceId: command.serviceId,
          start: command.start,
        });
        break;
      case 'cancel_reservation':
        result = this.cancelReservation({
          tenantId,
          phone,
          operationId,
          reservationId: command.reservationId,
        });
        break;
      case 'reschedule_reservation':
        result = this.rescheduleReservation({
          tenantId,
          phone,
          operationId,
          reservationId: command.reservationId,
          start: command.start,
        });
        break;
      case 'handoff':
        this.humanMode.add(`${tenantId}:${normalizePhone(phone)}`);
        result = {
          status: 'human_mode',
          messages: ['Um profissional assumirá seu atendimento.'],
        };
        break;
      default:
        result = {
          status: 'rejected',
          reason: 'unsupported_intent',
          messages: ['Não consegui identificar o pedido.'],
        };
    }

    return this.saveOperation(operationId, result);
  }

  createReservation({ tenantId, phone, operationId, serviceId, start }) {
    const config = this.tenantConfig.get(tenantId);
    if (!config) throw new Error('tenant_not_found');

    const customerPhone = normalizePhone(phone);
    const customerReservations = [...this.reservations.values()].filter(
      (reservation) =>
        reservation.tenantId === tenantId &&
        reservation.customerPhone === customerPhone &&
        reservation.status === 'confirmed',
    );
    if (customerReservations.length >= 2) {
      return {
        status: 'rejected',
        reason: 'future_reservation_limit',
        messages: ['O limite de duas reservas futuras foi atingido.'],
      };
    }

    const slotTaken = [...this.reservations.values()].some(
      (reservation) =>
        reservation.tenantId === tenantId &&
        reservation.calendarId === config.calendarId &&
        reservation.start === start &&
        reservation.status === 'confirmed',
    );
    if (slotTaken) {
      return {
        status: 'rejected',
        reason: 'slot_unavailable',
        messages: ['Esse horário não está mais disponível.'],
      };
    }

    const reservationId = `reservation-${++this.sequence}`;
    const pending = {
      id: reservationId,
      tenantId,
      customerPhone,
      serviceId,
      calendarId: config.calendarId,
      start,
      status: 'pending_calendar',
      eventId: null,
    };
    this.reservations.set(reservationId, pending);

    try {
      const event = this.calendar.create({
        operationId,
        calendarId: config.calendarId,
        customerPhone,
        serviceId,
        start,
      });
      pending.status = 'confirmed';
      pending.eventId = event.id;
      this.queueNotifications(tenantId, customerPhone, {
        kind: 'reservation_confirmed',
        reservationId,
        start,
      });
      return {
        status: 'confirmed',
        reservationId,
        eventId: event.id,
        messages: [`Reserva confirmada para ${start}.`],
      };
    } catch (error) {
      const event = this.calendar.findByOperation(operationId);
      if (event) {
        pending.status = 'confirmed';
        pending.eventId = event.id;
        this.queueNotifications(tenantId, customerPhone, {
          kind: 'reservation_confirmed',
          reservationId,
          start,
        });
        return {
          status: 'confirmed_after_reconciliation',
          reservationId,
          eventId: event.id,
          messages: [`Reserva confirmada para ${start}.`],
        };
      }
      pending.status = 'reconciliation_required';
      return {
        status: 'reconciliation_required',
        reservationId,
        reason: error.message,
        messages: ['Estou confirmando a disponibilidade. Aguarde um momento.'],
      };
    }
  }

  cancelReservation({ tenantId, phone, operationId, reservationId }) {
    const reservation = this.reservations.get(reservationId);
    if (!reservation || reservation.tenantId !== tenantId) {
      return { status: 'rejected', reason: 'reservation_not_found', messages: [] };
    }
    if (reservation.customerPhone !== normalizePhone(phone)) {
      return { status: 'rejected', reason: 'source_phone_mismatch', messages: [] };
    }
    if (reservation.status === 'cancelled') {
      return { status: 'completed', reservationId, messages: ['A reserva já estava cancelada.'] };
    }

    this.calendar.cancel(reservation.eventId);
    reservation.status = 'cancelled';
    return {
      status: 'cancelled',
      reservationId,
      messages: ['Reserva cancelada.'],
    };
  }

  rescheduleReservation({ tenantId, phone, operationId, reservationId, start }) {
    const reservation = this.reservations.get(reservationId);
    if (!reservation || reservation.tenantId !== tenantId) {
      return { status: 'rejected', reason: 'reservation_not_found', messages: [] };
    }
    if (reservation.customerPhone !== normalizePhone(phone)) {
      return { status: 'rejected', reason: 'source_phone_mismatch', messages: [] };
    }

    const previousStart = reservation.start;
    const event = this.calendar.reschedule(reservation.eventId, start);
    reservation.start = start;
    return {
      status: 'rescheduled',
      reservationId,
      eventId: event.id,
      previousStart,
      messages: [`Reserva remarcada para ${start}.`],
    };
  }

  queueNotifications(tenantId, customerPhone, payload) {
    const config = this.tenantConfig.get(tenantId);
    this.outbox.push({
      id: `outbox-${this.outbox.length + 1}`,
      tenantId,
      destination: customerPhone,
      kind: 'customer',
      payload,
      status: 'pending',
    });
    this.outbox.push({
      id: `outbox-${this.outbox.length + 1}`,
      tenantId,
      destination: config.professionalPhone,
      kind: 'professional',
      payload,
      status: 'pending',
    });
  }

  sendOutbox() {
    for (const item of this.outbox.filter((entry) => entry.status === 'pending')) {
      try {
        const text = item.payload.kind === 'reservation_confirmed'
          ? `Reserva ${item.payload.reservationId} confirmada para ${item.payload.start}.`
          : 'Atualização de atendimento.';
        const receipt = this.evolution.send(item.destination, text);
        item.status = 'accepted';
        item.receiptId = receipt.id;
      } catch (error) {
        item.status = 'failed_retryable';
        item.error = error.message;
      }
    }
  }

  sendDailySummary(tenantId) {
    if (this.failSummaryOnce) {
      this.failSummaryOnce = false;
      throw new Error('summary_read_failed');
    }
    const reservations = [...this.reservations.values()].filter(
      (reservation) => reservation.tenantId === tenantId,
    );
    const current = reservations.filter((reservation) => reservation.status === 'confirmed');
    const summary = {
      tenantId,
      totalReservations: current.length,
      reservationIds: current.map((reservation) => reservation.id),
    };
    const config = this.tenantConfig.get(tenantId);
    const receipt = this.email.send(
      config.professionalEmail,
      'Resumo diário',
      JSON.stringify(summary),
    );
    return { ...summary, receiptId: receipt.id };
  }

  saveOperation(operationId, result) {
    const stored = { operationId, result: clone(result) };
    this.operations.set(operationId, stored);
    return clone(result);
  }
}

function normalizePhone(phone) {
  return phone.replace(/\D/g, '');
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function createSystem() {
  const calendar = new FakeCalendar();
  const evolution = new FakeEvolution();
  const email = new FakeEmail();
  const api = new DomainApi({ calendar, evolution, email });
  api.configureTenant('tenant-test-001');
  api.configureTenant('tenant-test-002');
  return { api, calendar, evolution, email };
}

async function run() {
  const tests = [];
  const test = async (name, fn) => {
    try {
      await fn();
      tests.push({ name, status: 'PASS' });
    } catch (error) {
      tests.push({ name, status: 'FAIL', error: error.message });
    }
  };

  await test('webhook duplicado persiste uma mensagem', () => {
    const { api } = createSystem();
    const event = {
      tenantId: 'tenant-test-001',
      externalMessageId: 'msg-001',
      phone: '+55 (11) 99900-0001',
      text: 'Quero agendar',
    };
    assert.equal(api.ingestMessage(event).status, 'accepted');
    assert.equal(api.ingestMessage(event).status, 'duplicate');
    assert.equal(api.messages.size, 1);
  });

  await test('mensagem fromMe nao entra em atendimento', () => {
    const { api } = createSystem();
    const result = api.ingestMessage({
      tenantId: 'tenant-test-001',
      externalMessageId: 'msg-002',
      phone: '5511999000001',
      text: 'eco',
      fromMe: true,
    });
    assert.deepEqual(result, { status: 'ignored', reason: 'from_me' });
    assert.equal(api.messages.size, 0);
  });

  await test('agendamento confirmado gera um evento logico', () => {
    const { api, calendar } = createSystem();
    const result = api.executeCommand({
      tenantId: 'tenant-test-001',
      phone: '5511999000001',
      operationId: 'op-001',
      command: { intent: 'create_reservation', serviceId: 'jardinagem', start: '2026-12-10T14:00:00-03:00' },
    });
    assert.equal(result.status, 'confirmed');
    assert.equal(calendar.events.size, 1);
    assert.equal(api.reservations.get(result.reservationId).status, 'confirmed');
  });

  await test('repetir operacao nao duplica reserva', () => {
    const { api, calendar } = createSystem();
    const input = {
      tenantId: 'tenant-test-001',
      phone: '5511999000001',
      operationId: 'op-002',
      command: { intent: 'create_reservation', serviceId: 'jardinagem', start: '2026-12-11T14:00:00-03:00' },
    };
    const first = api.executeCommand(input);
    const second = api.executeCommand(input);
    assert.equal(second.reservationId, first.reservationId);
    assert.equal(calendar.events.size, 1);
    assert.equal(calendar.createCalls.length, 1);
  });

  await test('timeout apos criacao reconcilia sem duplicar evento', () => {
    const { api, calendar } = createSystem();
    calendar.failAfterCreateOnce = true;
    const result = api.executeCommand({
      tenantId: 'tenant-test-001',
      phone: '5511999000001',
      operationId: 'op-003',
      command: { intent: 'create_reservation', serviceId: 'jardinagem', start: '2026-12-12T14:00:00-03:00' },
    });
    assert.equal(result.status, 'confirmed_after_reconciliation');
    assert.equal(calendar.events.size, 1);
    assert.equal(calendar.createCalls.length, 1);
  });

  await test('duas reservas concorrentes ocupam o horario uma vez', async () => {
    const { api, calendar } = createSystem();
    const command = { intent: 'create_reservation', serviceId: 'jardinagem', start: '2026-12-13T14:00:00-03:00' };
    const results = await Promise.all([
      Promise.resolve().then(() => api.executeCommand({ tenantId: 'tenant-test-001', phone: '5511999000001', operationId: 'op-004a', command })),
      Promise.resolve().then(() => api.executeCommand({ tenantId: 'tenant-test-001', phone: '5511999000002', operationId: 'op-004b', command })),
    ]);
    assert.equal(results.filter((result) => result.status === 'confirmed').length, 1);
    assert.equal(results.filter((result) => result.reason === 'slot_unavailable').length, 1);
    assert.equal(calendar.events.size, 1);
  });

  await test('terceira reserva do mesmo numero e rejeitada', () => {
    const { api, calendar } = createSystem();
    for (const [index, start] of ['2026-12-14T14:00:00-03:00', '2026-12-15T14:00:00-03:00'].entries()) {
      const result = api.executeCommand({
        tenantId: 'tenant-test-001',
        phone: '5511999000001',
        operationId: `op-limit-${index}`,
        command: { intent: 'create_reservation', serviceId: 'jardinagem', start },
      });
      assert.equal(result.status, 'confirmed');
    }
    const third = api.executeCommand({
      tenantId: 'tenant-test-001',
      phone: '5511999000001',
      operationId: 'op-limit-3',
      command: { intent: 'create_reservation', serviceId: 'jardinagem', start: '2026-12-16T14:00:00-03:00' },
    });
    assert.equal(third.reason, 'future_reservation_limit');
    assert.equal(calendar.events.size, 2);
  });

  await test('cancelamento por outro numero e rejeitado', () => {
    const { api } = createSystem();
    const created = api.executeCommand({
      tenantId: 'tenant-test-001',
      phone: '5511999000001',
      operationId: 'op-cancel-create',
      command: { intent: 'create_reservation', serviceId: 'jardinagem', start: '2026-12-17T14:00:00-03:00' },
    });
    const result = api.executeCommand({
      tenantId: 'tenant-test-001',
      phone: '5511999000002',
      operationId: 'op-cancel-wrong-phone',
      command: { intent: 'cancel_reservation', reservationId: created.reservationId },
    });
    assert.equal(result.reason, 'source_phone_mismatch');
    assert.equal(api.reservations.get(created.reservationId).status, 'confirmed');
  });

  await test('remarcacao conserva a reserva logica', () => {
    const { api, calendar } = createSystem();
    const created = api.executeCommand({
      tenantId: 'tenant-test-001',
      phone: '5511999000001',
      operationId: 'op-reschedule-create',
      command: { intent: 'create_reservation', serviceId: 'jardinagem', start: '2026-12-18T14:00:00-03:00' },
    });
    const result = api.executeCommand({
      tenantId: 'tenant-test-001',
      phone: '5511999000001',
      operationId: 'op-reschedule',
      command: { intent: 'reschedule_reservation', reservationId: created.reservationId, start: '2026-12-18T16:00:00-03:00' },
    });
    assert.equal(result.status, 'rescheduled');
    assert.equal(api.reservations.size, 1);
    assert.equal(calendar.events.size, 1);
    assert.equal(api.reservations.get(created.reservationId).start, '2026-12-18T16:00:00-03:00');
  });

  await test('falha de aviso nao altera reserva confirmada', () => {
    const { api, evolution } = createSystem();
    const created = api.executeCommand({
      tenantId: 'tenant-test-001',
      phone: '5511999000001',
      operationId: 'op-notify',
      command: { intent: 'create_reservation', serviceId: 'jardinagem', start: '2026-12-19T14:00:00-03:00' },
    });
    evolution.failNext = true;
    api.sendOutbox();
    assert.equal(api.reservations.get(created.reservationId).status, 'confirmed');
    assert.ok(api.outbox.some((item) => item.status === 'failed_retryable'));
  });

  await test('handoff bloqueia nova resposta automatica', () => {
    const { api } = createSystem();
    const handoff = api.executeCommand({
      tenantId: 'tenant-test-001',
      phone: '5511999000001',
      operationId: 'op-handoff',
      command: { intent: 'handoff' },
    });
    assert.equal(handoff.status, 'human_mode');
    const next = api.executeCommand({
      tenantId: 'tenant-test-001',
      phone: '5511999000001',
      operationId: 'op-after-handoff',
      command: { intent: 'information', text: 'resposta automatica indevida' },
    });
    assert.equal(next.status, 'human_mode');
  });

  await test('resumo com falha de leitura nao retorna zero', () => {
    const { api } = createSystem();
    api.executeCommand({
      tenantId: 'tenant-test-001',
      phone: '5511999000001',
      operationId: 'op-summary-create',
      command: { intent: 'create_reservation', serviceId: 'jardinagem', start: '2026-12-20T14:00:00-03:00' },
    });
    api.failSummaryOnce = true;
    assert.throws(() => api.sendDailySummary('tenant-test-001'), /summary_read_failed/);
  });

  await test('isolamento entre empresas impede acesso cruzado', () => {
    const { api } = createSystem();
    const created = api.executeCommand({
      tenantId: 'tenant-test-001',
      phone: '5511999000001',
      operationId: 'op-tenant-a',
      command: { intent: 'create_reservation', serviceId: 'jardinagem', start: '2026-12-21T14:00:00-03:00' },
    });
    const result = api.executeCommand({
      tenantId: 'tenant-test-002',
      phone: '5511999000001',
      operationId: 'op-tenant-b-cross-access',
      command: { intent: 'cancel_reservation', reservationId: created.reservationId },
    });
    assert.equal(result.reason, 'reservation_not_found');
    assert.equal(api.reservations.get(created.reservationId).status, 'confirmed');
  });

  const passed = tests.filter((testResult) => testResult.status === 'PASS').length;
  const failed = tests.length - passed;
  const report = {
    simulation: 'NEXUS IA Matriz Universal',
    executedAt: NOW,
    environment: 'Node.js in-memory deterministic simulation',
    scope: 'workflow orchestration, domain ownership and provider failure behavior',
    realIntegrations: false,
    totals: { tests: tests.length, passed, failed },
    tests,
  };

  const reportPath = resolve(dirname(new URL(import.meta.url).pathname), 'simulation-report.json');
  await mkdir(dirname(reportPath), { recursive: true });
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);

  console.log(`Simulation: ${passed}/${tests.length} passed`);
  for (const testResult of tests) {
    const suffix = testResult.error ? ` - ${testResult.error}` : '';
    console.log(`${testResult.status} ${testResult.name}${suffix}`);
  }
  console.log(`Report: ${reportPath}`);

  if (failed > 0) process.exitCode = 1;
}

await run();
