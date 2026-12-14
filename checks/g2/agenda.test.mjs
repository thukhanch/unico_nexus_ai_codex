import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import pg from "pg";
import { createCadastroFixture } from "./fixtures.mjs";

async function connect(t) {
	const c = new pg.Client({ connectionTimeoutMillis: 5000 });
	await c.connect();
	t.after(() => c.end());
	await c.query("SET statement_timeout = '10s'");
	return c;
}

async function appointment(c, f) {
	const { rows } = await c.query(
		"INSERT INTO appointments(tenant_id,lead_id,service_id,idempotency_key) VALUES ($1,$2,$3,$4) RETURNING id",
		[f.tenantId, f.leadId, f.serviceId, randomUUID()],
	);
	return rows[0].id;
}

async function block(c, f) {
	const { rows } = await c.query(
		"INSERT INTO calendar_blocks(tenant_id) VALUES ($1) RETURNING id",
		[f.tenantId],
	);
	return rows[0].id;
}

async function calendar(c, f) {
	const id = randomUUID();
	const professional = randomUUID();
	await c.query(
		"INSERT INTO professionals(id,tenant_id,display_name,professional_type) VALUES ($1,$2,'Teste','gardener')",
		[professional, f.tenantId],
	);
	await c.query(
		"INSERT INTO professional_services(tenant_id,professional_id,service_id) VALUES ($1,$2,$3)",
		[f.tenantId, professional, f.serviceId],
	);
	await c.query(
		"INSERT INTO calendar_mappings(id,tenant_id,professional_id,provider,external_calendar_id,account_ref,timezone) VALUES ($1,$2,$3,'google',$4,'fixture','UTC')",
		[id, f.tenantId, professional, id],
	);
	return id;
}

function slot(f, opts = {}) {
	const start = opts.start ?? Date.now() + 86400000;
	return {
		id: randomUUID(),
		tenant: f.tenantId,
		appointment: null,
		block: null,
		action: "create",
		revision: 1,
		calendar: f.calendarMappingId,
		start,
		end: start + 45 * 60000,
		token: randomUUID(),
		...opts,
	};
}

async function admit(c, o) {
	const timed = o.action !== "cancel";
	return c.query(
		`INSERT INTO agenda_operations(id,tenant_id,appointment_id,block_id,action,
			expected_revision,calendar_mapping_id,starts_at,ends_at,selected_slot_token,
			attempt_id,lease_until) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,
			gen_random_uuid(),clock_timestamp()+interval '10 minutes') RETURNING *`,
		[
			o.id,
			o.tenant,
			o.appointment,
			o.block,
			o.action,
			o.revision,
			timed ? o.calendar : null,
			timed ? new Date(o.start) : null,
			timed ? new Date(o.end) : null,
			timed ? o.token : null,
		],
	);
}

// A synthetic observation, timestamped by the database like the command.
// Absence attests the lookup target. Presence additionally attests the interval.
async function receipt(c, command, target, outcome = "present") {
	const { rows } = await c.query("SELECT clock_timestamp()::text AS instant");
	return {
		operation_id: command.id,
		event_id: target.id.replaceAll("-", ""),
		calendar_mapping_id: target.calendar,
		outcome,
		receipt_ref: randomUUID(),
		starts_at: new Date(target.start).toISOString(),
		ends_at: new Date(target.end).toISOString(),
		observed_at: rows[0].instant,
	};
}

async function settle(c, o, state, event = null, release = null, prior = null) {
	return c.query(
		`UPDATE agenda_operations SET state=$3,external_event_id=$4,
		event_receipt=$5,release_receipt=$6,prior_receipt=$7 WHERE tenant_id=$1 AND id=$2`,
		[o.tenant, o.id, state, event?.event_id ?? null, event, release, prior],
	);
}

// Hold the first write until PostgreSQL identifies its backend as the actual
// blocker of the second writer. Commit only after observing this barrier.
async function dispute(a, b, first, second, error) {
	await Promise.all([a.query("BEGIN"), b.query("BEGIN")]);
	try {
		await admit(a, first);
		const result = admit(b, second).then(
			() => null,
			(e) => e,
		);
		const deadline = Date.now() + 5000;
		for (;;) {
			const { rows } = await a.query(
				"SELECT pg_backend_pid() = ANY(pg_blocking_pids($1)) AS blocked",
				[b.processID],
			);
			if (rows[0].blocked) break;
			assert.ok(
				Date.now() < deadline,
				"second backend did not block on first writer",
			);
			await delay(10);
		}
		await a.query("COMMIT");
		assert.match((await result)?.code ?? "", error);
	} finally {
		await Promise.all([a.query("ROLLBACK"), b.query("ROLLBACK")]);
	}
}

test("quota serializa duas contas e calendarios do mesmo telefone; outro tenant independente", async (t) => {
	const a = await connect(t),
		b = await connect(t);
	const f = await createCadastroFixture(a);
	const other = await createCadastroFixture(a);
	const account = randomUUID();
	await a.query(
		"INSERT INTO channel_accounts(id,tenant_id,provider,instance_name,credential_ref) VALUES ($1,$2,'evolution',$3,'fixture')",
		[account, f.tenantId, account],
	);
	async function capture(tenant, channel) {
		const { rows } = await a.query("SELECT capture_lead($1,$2,$3,$4) AS id", [
			tenant,
			channel,
			randomUUID(),
			f.phoneNormalized,
		]);
		return rows[0].id;
	}
	const secondLead = await capture(f.tenantId, account);
	assert.notEqual(secondLead, f.leadId);
	const initial = slot(f, { appointment: await appointment(a, f) });
	await admit(a, initial);
	await settle(a, initial, "uncertain");
	const one = slot(f, {
		appointment: await appointment(a, f),
		start: initial.end,
	});
	const two = slot(f, {
		appointment: await appointment(a, { ...f, leadId: secondLead }),
		calendar: await calendar(a, f),
	});
	await dispute(a, b, one, two, /^23514$/);
	const { rows } = await a.query(
		"SELECT id,state FROM agenda_operations WHERE tenant_id=$1 ORDER BY state",
		[f.tenantId],
	);
	assert.deepEqual(rows, [
		{ id: one.id, state: "pending" },
		{ id: initial.id, state: "uncertain" },
	]);
	await assert.rejects(admit(a, two), { constraint: "agenda_phone_quota" });
	const otherLead = await capture(other.tenantId, other.channelAccountId);
	await admit(
		b,
		slot(other, {
			appointment: await appointment(b, { ...other, leadId: otherLead }),
		}),
	);
	await settle(
		a,
		initial,
		"failed",
		null,
		await receipt(a, initial, initial, "absent"),
	);
	await admit(b, two);
});

test("intervalos de reserva e bloqueio disputam nos dois sentidos; adjacencia e calendario independente", async (t) => {
	const a = await connect(t),
		b = await connect(t);
	for (const blockFirst of [true, false]) {
		const f = await createCadastroFixture(a);
		const appt = await appointment(a, f),
			blockId = await block(a, f);
		const first = slot(
			f,
			blockFirst ? { block: blockId } : { appointment: appt },
		);
		const second = slot(f, {
			start: first.start + 30 * 60000,
			...(blockFirst ? { appointment: appt } : { block: blockId }),
		});
		await dispute(a, b, first, second, /^23P01$/);
		await admit(b, {
			...second,
			start: first.end,
			end: first.end + 45 * 60000,
		});
		const independent = slot(f, {
			block: await block(a, f),
			calendar: await calendar(a, f),
			start: first.start,
		});
		await a.query("BEGIN");
		try {
			const future = first.start + 86400000;
			await admit(a, slot(f, { block: await block(a, f), start: future }));
			await admit(b, {
				...independent,
				start: future,
				end: future + 45 * 60000,
			});
		} finally {
			await a.query("ROLLBACK");
		}
		const { rows } = await b.query(
			"SELECT count(*)::int AS n FROM agenda_operations WHERE tenant_id=$1 AND state='pending'",
			[f.tenantId],
		);
		assert.equal(rows[0].n, 3);
	}
});

test("projecoes, horario passado e habilitacao do profissional protegidos na escrita", async (t) => {
	const c = await connect(t),
		f = await createCadastroFixture(c);
	const id = await appointment(c, f),
		bid = await block(c, f);
	await assert.rejects(
		c.query(
			"INSERT INTO appointments(tenant_id,lead_id,service_id,idempotency_key,status) VALUES ($1,$2,$3,$4,'confirmed')",
			[f.tenantId, f.leadId, f.serviceId, randomUUID()],
		),
		{ code: "23514" },
	);
	await assert.rejects(
		c.query(
			"INSERT INTO calendar_blocks(tenant_id,status) VALUES ($1,'confirmed')",
			[f.tenantId],
		),
		{ code: "23514" },
	);
	for (const [name, key] of [
		["appointments", id],
		["calendar_blocks", bid],
	]) {
		await assert.rejects(
			c.query(`UPDATE ${name} SET status='confirmed' WHERE id=$1`, [key]),
			{ code: "23514" },
		);
		await assert.rejects(
			c.query(`UPDATE ${name} SET revision=revision+1 WHERE id=$1`, [key]),
			{ code: "23514" },
		);
	}
	await assert.rejects(
		admit(c, slot(f, { appointment: id, start: Date.now() - 10000 })),
		{ code: "23514" },
	);
	await c.query(
		"UPDATE professional_services SET status='inactive' WHERE tenant_id=$1 AND service_id=$2",
		[f.tenantId, f.serviceId],
	);
	await assert.rejects(admit(c, slot(f, { appointment: id })), {
		code: "23514",
	});
	assert.equal(
		(await c.query("SELECT status FROM appointments WHERE id=$1", [id])).rows[0]
			.status,
		"requested",
	);
});

test("timeout, replay, remarcacao parcial e cancelamento exigem recibos do evento correto", async (t) => {
	const c = await connect(t),
		f = await createCadastroFixture(c);
	const id = await appointment(c, f);
	const create = slot(f, { appointment: id });
	const initial = (await admit(c, create)).rows[0];
	assert.match(initial.planned_event_id, /^[0-9a-v]{32}$/);
	assert.equal(initial.external_event_id, null);
	await settle(c, create, "uncertain");
	const lookup = (
		await c.query(
			"SELECT calendar_mapping_id,planned_event_id FROM agenda_operations WHERE tenant_id=$1 AND id=$2",
			[f.tenantId, create.id],
		)
	).rows[0];
	assert.deepEqual(lookup, {
		calendar_mapping_id: create.calendar,
		planned_event_id: initial.planned_event_id,
	});
	assert.equal((await admit(c, create)).rowCount, 0);
	await assert.rejects(admit(c, { ...create, token: randomUUID() }), {
		code: "23505",
	});
	await assert.rejects(settle(c, create, "applied"), { code: "23514" });
	const original = await receipt(c, create, create);
	await assert.rejects(
		settle(c, create, "applied", { ...original, ends_at: original.starts_at }),
		{ code: "23514" },
	);
	await settle(c, create, "applied", original);
	const other = slot(f, {
		appointment: await appointment(c, f),
		start: create.end + 86400000,
	});
	await admit(c, other);
	const move = slot(f, { appointment: id, action: "move", start: create.end });
	await admit(c, move);
	const staleRemoval = await receipt(c, move, create, "absent");
	const newEvent = await receipt(c, move, move);
	await settle(c, move, "uncertain", newEvent);
	for (const start of [create.start, move.start]) {
		await assert.rejects(
			admit(c, slot(f, { block: await block(c, f), start })),
			{ code: "23P01" },
		);
	}
	await assert.rejects(admit(c, { ...move, id: randomUUID() }), {
		code: "23505",
	});
	await assert.rejects(settle(c, move, "applied", newEvent, staleRemoval), {
		code: "23514",
	});
	const removed = await receipt(c, move, create, "absent");
	await assert.rejects(
		settle(c, move, "applied", newEvent, {
			...removed,
			operation_id: create.id,
		}),
		{ code: "23514" },
	);
	await assert.rejects(
		settle(c, move, "applied", newEvent, {
			...removed,
			event_id: newEvent.event_id,
		}),
		{ code: "23514" },
	);
	await settle(c, move, "applied", newEvent, removed);
	assert.equal((await admit(c, move)).rowCount, 0);
	await admit(c, slot(f, { block: await block(c, f), start: create.start }));
	assert.deepEqual(
		(
			await c.query("SELECT status,revision FROM appointments WHERE id=$1", [
				id,
			])
		).rows[0],
		{ status: "confirmed", revision: 2 },
	);
	const cancel = slot(f, { appointment: id, action: "cancel", revision: 2 });
	await admit(c, cancel);
	await settle(c, cancel, "uncertain");
	await assert.rejects(
		admit(c, slot(f, { block: await block(c, f), start: move.start })),
		{ code: "23P01" },
	);
	await settle(
		c,
		cancel,
		"applied",
		null,
		await receipt(c, cancel, move, "absent"),
	);
	await admit(c, slot(f, { block: await block(c, f), start: move.start }));
	assert.deepEqual(
		(
			await c.query("SELECT status,revision FROM appointments WHERE id=$1", [
				id,
			])
		).rows[0],
		{ status: "cancelled", revision: 3 },
	);
});

test("espera possui oferta exclusiva, token vigente e vencimento pelo banco", async (t) => {
	const c = await connect(t),
		f = await createCadastroFixture(c);
	const offer = slot(f);
	const sql = `INSERT INTO waitlist_entries(tenant_id,lead_id,service_id,status,offer_token,
		calendar_mapping_id,offered_start,offered_end,offer_expires_at)
		VALUES ($1,$2,$3,'offered',$4,$5,$6,$7,clock_timestamp()+interval '10 minutes') RETURNING id`;
	const args = [
		f.tenantId,
		f.leadId,
		f.serviceId,
		offer.id,
		offer.calendar,
		new Date(offer.start),
		new Date(offer.end),
	];
	const { id } = (await c.query(sql, args)).rows[0];
	await assert.rejects(
		c.query(
			sql,
			args.map((v, i) => (i === 3 ? randomUUID() : v)),
		),
		{ code: "23P01" },
	);
	async function answer(token) {
		return (
			await c.query("SELECT agenda_answer_offer($1,$2,$3,true) AS ok", [
				f.tenantId,
				id,
				token,
			])
		).rows[0].ok;
	}
	assert.equal(await answer(randomUUID()), false);
	await c.query(
		"UPDATE waitlist_entries SET offer_expires_at=clock_timestamp() WHERE id=$1",
		[id],
	);
	assert.equal(await answer(offer.id), false);
	await c.query(
		"UPDATE waitlist_entries SET offer_token=$2,offer_expires_at=clock_timestamp()+interval '1 hour' WHERE id=$1",
		[id, offer.token],
	);
	assert.equal(await answer(offer.id), false);
	assert.equal(await answer(offer.token), true);
	assert.equal(await answer(offer.token), false);
});

test("troca exige prova de que o original sobreviveu para restaurar a reserva", async (t) => {
	const c = await connect(t),
		f = await createCadastroFixture(c);
	const id = await appointment(c, f);
	const original = slot(f, { appointment: id });
	await admit(c, original);
	await settle(c, original, "applied", await receipt(c, original, original));
	const move = slot(f, {
		appointment: id,
		action: "move",
		start: original.end,
	});
	await admit(c, move);
	const absentNew = await receipt(c, move, move, "absent");
	const stalePresence = await receipt(c, move, original);
	const absentOld = await receipt(c, move, original, "absent");
	await settle(c, move, "uncertain", null, absentNew, absentOld);
	await assert.rejects(settle(c, move, "uncertain"), { code: "23514" });
	await assert.rejects(
		settle(c, move, "failed", null, absentNew, stalePresence),
		{ code: "23514" },
	);
	await assert.rejects(settle(c, move, "failed", null, absentNew), {
		code: "23514",
	});
	await assert.rejects(settle(c, move, "failed", null, absentNew, absentOld), {
		code: "23514",
	});
	assert.equal(
		(await c.query("SELECT status FROM appointments WHERE id=$1", [id])).rows[0]
			.status,
		"pending_error",
	);
	for (const start of [original.start, move.start]) {
		await assert.rejects(
			admit(c, slot(f, { block: await block(c, f), start })),
			{ code: "23P01" },
		);
	}
	const nowAbsent = await receipt(c, move, move, "absent");
	const survived = await receipt(c, move, original);
	await settle(c, move, "failed", null, nowAbsent, survived);
	assert.deepEqual(
		(
			await c.query("SELECT status,revision FROM appointments WHERE id=$1", [
				id,
			])
		).rows[0],
		{ status: "confirmed", revision: 1 },
	);
	await admit(c, slot(f, { block: await block(c, f), start: move.start }));
	await assert.rejects(
		admit(c, slot(f, { block: await block(c, f), start: original.start })),
		{ code: "23P01" },
	);
});

test("eliminacao preserva historico terminal e protege incerteza", async (t) => {
	const c = await connect(t),
		f = await createCadastroFixture(c);
	const id = await appointment(c, f);
	await c.query(
		`UPDATE appointments SET attendee_name='Pessoa ficticia',
        requested_criteria='{"nota":"ficticia"}',offered_slots='["opcao ficticia"]' WHERE id=$1`,
		[id],
	);
	const create = slot(f, { appointment: id });
	await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
	await assert.rejects(admit(c, create), { code: "0A000" });
	await c.query("ROLLBACK");
	await admit(c, create);
	await settle(c, create, "uncertain");
	const erase = () =>
		c.query("DELETE FROM leads WHERE tenant_id=$1 AND id=$2", [
			f.tenantId,
			f.leadId,
		]);
	await assert.rejects(erase(), { code: "23503" });
	await settle(c, create, "applied", await receipt(c, create, create));
	const cancel = slot(f, { appointment: id, action: "cancel" });
	await admit(c, cancel);
	await settle(
		c,
		cancel,
		"applied",
		null,
		await receipt(c, cancel, create, "absent"),
	);
	assert.equal((await erase()).rowCount, 1);
	const row = (
		await c.query(
			`SELECT status,revision,lead_id,phone_normalized,attendee_name,
        requested_criteria,offered_slots FROM appointments WHERE id=$1`,
			[id],
		)
	).rows[0];
	assert.deepEqual(row, {
		status: "cancelled",
		revision: 2,
		lead_id: null,
		phone_normalized: null,
		attendee_name: null,
		requested_criteria: {},
		offered_slots: [],
	});
	assert.equal(
		(
			await c.query(
				"SELECT count(*)::int AS n FROM agenda_operations WHERE appointment_id=$1",
				[id],
			)
		).rows[0].n,
		2,
	);
});
