import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import pg from "pg";
import { createCadastroFixture } from "./fixtures.mjs";

async function connection(t) {
	const db = new pg.Client();
	t.after(() => db.end());
	await db.connect();
	return db;
}

async function transaction(t) {
	const db = await connection(t);
	await db.query("BEGIN");
	// Closing the connection rolls back this test's uncommitted fixtures.
	return db;
}

async function rejectsSQL(db, code, sql, values = []) {
	await db.query("SAVEPOINT rejected_write");
	try {
		await assert.rejects(db.query(sql, values), { code });
	} finally {
		await db.query("ROLLBACK TO rejected_write");
		await db.query("RELEASE rejected_write");
	}
}

async function capture(db, f, event, name, phone = f.phoneNormalized) {
	const result = await db.query(
		"SELECT public.capture_lead($1,$2,$3,$4,$5) AS id",
		[f.tenantId, f.channelAccountId, event, phone, name],
	);
	return result.rows[0].id;
}

async function snapshot(db, id) {
	// Cast before sending to JS to preserve PostgreSQL timestamp precision.
	const result = await db.query(
		`SELECT to_jsonb(l)::text AS lead, (to_jsonb(c) - 'capture_origin_id')::text AS copy,
			c.capture_origin_id AS origin
		 FROM public.leads l FULL JOIN nexus.lead_captures c USING (id)
		 WHERE coalesce(l.id,c.id) = $1`,
		[id],
	);
	return result.rows[0];
}

test("catalogo valida calendario, fuso, preco, disponibilidade e vinculos da empresa", async (t) => {
	const db = await transaction(t);
	const a = await createCadastroFixture(db);
	const b = await createCadastroFixture(db);
	await rejectsSQL(
		db,
		"23503",
		"UPDATE public.leads SET service_id=$1 WHERE id=$2",
		[b.serviceId, a.leadId],
	);
	await rejectsSQL(
		db,
		"23503",
		"INSERT INTO public.calendar_mappings(tenant_id,professional_id,provider,external_calendar_id,account_ref,timezone) VALUES ($1,$2,'google',$3,'fixture','UTC')",
		[a.tenantId, b.professionalId, randomUUID()],
	);
	await rejectsSQL(
		db,
		"23503",
		"UPDATE public.professional_services SET service_id=$1 WHERE tenant_id=$2",
		[b.serviceId, a.tenantId],
	);
	await rejectsSQL(
		db,
		"23514",
		"UPDATE public.tenants SET timezone='Fixture/Invalid' WHERE id=$1",
		[a.tenantId],
	);
	await rejectsSQL(
		db,
		"23514",
		"UPDATE public.services SET price_cents=100 WHERE id=$1",
		[a.serviceId],
	);
	await rejectsSQL(
		db,
		"23514",
		"UPDATE public.services SET duration_minutes=0 WHERE id=$1",
		[a.serviceId],
	);
	await rejectsSQL(
		db,
		"23514",
		"INSERT INTO public.tenant_settings(tenant_id,template_family,template_version,administrative_data) VALUES ($1,'teste','1','[]')",
		[a.tenantId],
	);
	await db.query(
		"UPDATE public.services SET price_cents=0,currency='BRL' WHERE id=$1",
		[a.serviceId],
	);
	await rejectsSQL(
		db,
		"23505",
		`INSERT INTO public.calendar_mappings
		(tenant_id, professional_id, provider, external_calendar_id, account_ref, timezone)
		VALUES ($1,$2,'google',$3,'fixture-ref','UTC')`,
		[a.tenantId, a.professionalId, randomUUID()],
	);
	const availability = `INSERT INTO public.availability_rules(tenant_id,professional_id,weekday,start_time,end_time,valid_from,valid_until)
		VALUES ($1,$2,$3,$4,$5,$6,$7)`;
	for (const invalid of [
		[8, "09:00", "10:00", null, null],
		[1, "09:00", "09:00", null, null],
		[1, "09:00", "10:00", "2030-05-02", "2030-05-01"],
	]) {
		await rejectsSQL(db, "23514", availability, [
			a.tenantId,
			a.professionalId,
			...invalid,
		]);
	}
	await db.query(availability, [
		a.tenantId,
		a.professionalId,
		7,
		"09:00",
		"10:00",
		null,
		null,
	]);
});

test("espelho tem as mesmas colunas e valores, origem imutavel e acesso restrito", async (t) => {
	const db = await transaction(t);
	await db.query("SET CONSTRAINTS ALL IMMEDIATE");
	const a = await createCadastroFixture(db);
	const b = await createCadastroFixture(db);
	const columns = async (table) =>
		(
			await db.query(
				`SELECT attname,atttypid,atttypmod,attnotnull FROM pg_attribute
		 WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped ORDER BY attname`,
				[table],
			)
		).rows;
	const copy = await columns("nexus.lead_captures");
	assert.deepEqual(
		copy.filter((c) => c.attname !== "capture_origin_id"),
		await columns("public.leads"),
	);
	assert.deepEqual(
		copy.find((c) => c.attname === "capture_origin_id"),
		{
			attname: "capture_origin_id",
			atttypid: 2950,
			atttypmod: -1,
			attnotnull: true,
		},
	);
	const access =
		await db.query(`SELECT has_schema_privilege('nexus_n8n','nexus','USAGE') AS usage,
		has_table_privilege('nexus_n8n','nexus.lead_captures','SELECT,INSERT,UPDATE,DELETE,TRUNCATE') AS access,
		has_function_privilege('nexus_n8n','public.capture_lead(uuid,uuid,text,text,text)','EXECUTE') AS capture`);
	assert.deepEqual(access.rows[0], {
		usage: false,
		access: false,
		capture: false,
	});
	const before = await snapshot(db, a.leadId);
	assert.equal(before.copy, before.lead);
	assert.equal(before.origin, a.channelAccountId);
	await db.query(
		`UPDATE public.leads SET name='Nome ficticio',origin='fixture',last_intent='agendar',
		service_id=$1,professional_id=$2,status='in_service' WHERE id=$3`,
		[a.serviceId, a.professionalId, a.leadId],
	);
	const after = await snapshot(db, a.leadId);
	assert.notEqual(after.lead, before.lead);
	assert.equal(after.lead, after.copy);
	assert.equal(
		JSON.parse(after.lead).created_at,
		JSON.parse(before.lead).created_at,
	);
	await rejectsSQL(
		db,
		"23514",
		"UPDATE public.leads SET tenant_id=$1,channel_account_id=$2 WHERE id=$3",
		[b.tenantId, b.channelAccountId, a.leadId],
	);
	await rejectsSQL(
		db,
		"23514",
		"UPDATE nexus.lead_captures SET capture_origin_id=$1 WHERE id=$2",
		[b.channelAccountId, a.leadId],
	);
	await rejectsSQL(
		db,
		"23514",
		"UPDATE nexus.lead_captures SET name='Divergente' WHERE id=$1",
		[a.leadId],
	);
	await rejectsSQL(
		db,
		"23514",
		"UPDATE public.channel_accounts SET instance_name=$1 WHERE id=$2",
		[randomUUID(), a.channelAccountId],
	);
	await db.query("SET CONSTRAINTS leads_require_capture IMMEDIATE");
	await rejectsSQL(db, "23503", "DELETE FROM nexus.lead_captures WHERE id=$1", [
		a.leadId,
	]);
	assert.deepEqual(await snapshot(db, a.leadId), after);
	await db.query(
		"UPDATE public.channel_accounts SET status='inactive' WHERE id=$1",
		[a.channelAccountId],
	);
	await rejectsSQL(db, "23514", "SELECT public.capture_lead($1,$2,$3,$4)", [
		a.tenantId,
		a.channelAccountId,
		randomUUID(),
		a.phoneNormalized,
	]);
	assert.deepEqual(await snapshot(db, a.leadId), after);
});

test("rollback da primeira captura libera o evento e o contato para nova tentativa", async (t) => {
	const db = await transaction(t);
	const a = await createCadastroFixture(db);
	const event = randomUUID();
	const phone = "+15550100102";
	await db.query("SAVEPOINT first_capture");
	const firstId = await capture(db, a, event, "Primeira tentativa", phone);
	const first = await snapshot(db, firstId);
	assert.equal(first.lead, first.copy);
	await db.query("ROLLBACK TO first_capture");
	assert.equal(await snapshot(db, firstId), undefined);
	const receipt = await db.query(
		"SELECT public.inbound_event_seen($1,$2,$3) AS seen",
		[a.tenantId, a.channelAccountId, event],
	);
	assert.equal(receipt.rows[0].seen, false);
	const retryId = await capture(db, a, event, "Nova tentativa", phone);
	assert.notEqual(retryId, firstId);
	const retry = await snapshot(db, retryId);
	assert.equal(retry.lead, retry.copy);
	assert.equal(JSON.parse(retry.lead).name, "Nova tentativa");
});

for (const erased of ["A", "B"]) {
	test(`eliminacao de ${erased}, replay antigo e recaptura conservam o outro negocio`, async (t) => {
		const db = await transaction(t);
		const a = await createCadastroFixture(db);
		const b = await createCadastroFixture(db);
		const phone = "+15550100100";
		const event = randomUUID();
		const idA = await capture(db, a, event, "Contato A", phone);
		const idB = await capture(db, b, event, "Contato B", phone);
		assert.notEqual(idA, idB);
		const [gone, survivor, goneId, survivorId] =
			erased === "A" ? [a, b, idA, idB] : [b, a, idB, idA];
		const kept = await snapshot(db, survivorId);
		assert.equal(kept.lead, kept.copy);
		assert.equal(kept.origin, survivor.channelAccountId);
		assert.equal(await capture(db, gone, event, "Replay", phone), goneId);
		await db.query("DELETE FROM public.leads WHERE id=$1 AND tenant_id=$2", [
			goneId,
			gone.tenantId,
		]);
		assert.equal(await snapshot(db, goneId), undefined);
		assert.equal(await capture(db, gone, event, "Replay", phone), null);
		assert.equal(await snapshot(db, goneId), undefined);
		const freshEvent = randomUUID();
		const freshId = await capture(db, gone, freshEvent, "Recaptura", phone);
		assert.notEqual(freshId, goneId);
		assert.notEqual(freshId, survivorId);
		const fresh = await snapshot(db, freshId);
		assert.equal(fresh.lead, fresh.copy);
		assert.equal(fresh.origin, gone.channelAccountId);
		assert.equal(JSON.parse(fresh.lead).name, "Recaptura");
		assert.equal(await capture(db, gone, freshEvent, "Replay", phone), freshId);
		assert.equal(await capture(db, gone, event, "Replay antigo", phone), null);
		assert.deepEqual(await snapshot(db, freshId), fresh);
		assert.deepEqual(await snapshot(db, survivorId), kept);
		const { rows } = await db.query(
			"SELECT tenant_id,id FROM public.leads WHERE tenant_id=ANY($1::uuid[]) AND phone_normalized=$2",
			[[a.tenantId, b.tenantId], phone],
		);
		assert.deepEqual(
			new Set(rows.map((row) => row.id)),
			new Set([freshId, survivorId]),
		);
	});
}

test("disputa do recibo, resposta perdida e rollback apos falha na escrita do espelho", async (t) => {
	const first = await connection(t);
	const second = await connection(t);
	const observer = await connection(t);
	await first.query("BEGIN");
	const a = await createCadastroFixture(first);
	await first.query("COMMIT");
	const event = randomUUID();
	const phone = "+15550100101";
	await first.query("BEGIN");
	const id = await capture(first, a, event, "Vencedor", phone);
	await second.query("BEGIN");
	await second.query("SET LOCAL statement_timeout='10s'");
	const waiting = capture(second, a, event, "Replay", phone);
	// Attach a handler while the observer checks the real PostgreSQL lock barrier.
	waiting.catch(() => {});
	try {
		const deadline = Date.now() + 5000;
		while (true) {
			const { rows } = await observer.query(
				"SELECT $1::integer=ANY(pg_blocking_pids($2)) AS blocked",
				[first.processID, second.processID],
			);
			if (rows[0].blocked) break;
			assert.ok(
				Date.now() < deadline,
				"second capture must wait for the first transaction",
			);
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
		await first.query("COMMIT");
		assert.equal(await waiting, id);
		await second.query("COMMIT");
	} finally {
		await first.query("ROLLBACK");
		await waiting.catch(() => {});
		await second.query("ROLLBACK");
	}
	const saved = await snapshot(observer, id);
	assert.equal(saved.lead, saved.copy);
	assert.equal(JSON.parse(saved.lead).name, "Vencedor");
	assert.equal(
		await capture(observer, a, event, "Resposta perdida", phone),
		id,
	);
	assert.deepEqual(await snapshot(observer, id), saved);

	// Block only this fixture's mirror row. The lead UPDATE runs before its AFTER trigger.
	await first.query("BEGIN");
	await first.query(
		"SELECT id FROM nexus.lead_captures WHERE id=$1 FOR UPDATE",
		[id],
	);
	const retry = randomUUID();
	try {
		await second.query("BEGIN");
		await second.query("SET LOCAL lock_timeout='250ms'");
		await assert.rejects(capture(second, a, retry, "Correcao", phone), {
			code: "55P03",
		});
	} finally {
		await second.query("ROLLBACK");
		await first.query("ROLLBACK");
	}
	assert.deepEqual(await snapshot(observer, id), saved);
	const { rows } = await observer.query(
		"SELECT public.inbound_event_seen($1,$2,$3) AS seen",
		[a.tenantId, a.channelAccountId, retry],
	);
	assert.equal(rows[0].seen, false);
	assert.equal(await capture(observer, a, retry, "Correcao", phone), id);
	const corrected = await snapshot(observer, id);
	assert.equal(corrected.lead, corrected.copy);
	assert.equal(JSON.parse(corrected.lead).name, "Correcao");
});

async function appointment(db, f) {
	const { rows } = await db.query(
		"INSERT INTO public.appointments(tenant_id,lead_id,service_id,idempotency_key) VALUES ($1,$2,$3,$4) RETURNING id",
		[f.tenantId, f.leadId, f.serviceId, randomUUID()],
	);
	return rows[0].id;
}

const occupy = `INSERT INTO public.agenda_operations
	(id,tenant_id,appointment_id,action,expected_revision,calendar_mapping_id,starts_at,ends_at,
	 selected_slot_token,attempt_id,lease_until)
	VALUES (gen_random_uuid(),$1,$2,'create',1,$3,$4::timestamptz,$4::timestamptz + interval '45 minutes',
	 gen_random_uuid()::text,gen_random_uuid(),now() + interval '10 minutes')`;

test("reativar calendario preserva UUID e a exclusao do intervalo pendente", async (t) => {
	const db = await transaction(t);
	const f = await createCadastroFixture(db);
	const id = f.calendarMappingId;
	const start = new Date(Date.now() + 86400000);
	await db.query(occupy, [f.tenantId, await appointment(db, f), id, start]);
	await db.query(
		"UPDATE public.calendar_mappings SET status='inactive' WHERE id=$1",
		[id],
	);
	await rejectsSQL(
		db,
		"23514",
		`INSERT INTO public.calendar_mappings
		(tenant_id,professional_id,provider,external_calendar_id,account_ref,timezone)
		VALUES ($1,$2,'google','primary','fixture','UTC')`,
		[f.tenantId, f.professionalId],
	);
	// The old partial index allowed a second mapping ID as soon as the first was inactive.
	await rejectsSQL(
		db,
		"23505",
		`INSERT INTO public.calendar_mappings
		(tenant_id,professional_id,provider,external_calendar_id,account_ref,timezone)
		SELECT tenant_id,professional_id,provider,external_calendar_id,account_ref,timezone
		FROM public.calendar_mappings WHERE id=$1`,
		[id],
	);
	await rejectsSQL(
		db,
		"23514",
		"UPDATE public.calendar_mappings SET provider='other' WHERE id=$1",
		[id],
	);
	await rejectsSQL(
		db,
		"23514",
		"UPDATE public.calendar_mappings SET external_calendar_id=$2 WHERE id=$1",
		[id, randomUUID()],
	);
	await rejectsSQL(
		db,
		"23514",
		"DELETE FROM public.calendar_mappings WHERE id=$1",
		[id],
	);
	await db.query(
		"UPDATE public.calendar_mappings SET status='active' WHERE id=$1",
		[id],
	);
	await rejectsSQL(db, "23P01", occupy, [
		f.tenantId,
		await appointment(db, f),
		id,
		start,
	]);
});

test("telefone original do lead preserva a cota depois de duas reservas", async (t) => {
	const db = await transaction(t);
	const f = await createCadastroFixture(db);
	const start = Date.now() + 86400000;
	for (let i = 0; i < 2; i++) {
		await db.query(occupy, [
			f.tenantId,
			await appointment(db, f),
			f.calendarMappingId,
			new Date(start + i * 3600000),
		]);
	}
	const before = await snapshot(db, f.leadId);
	await rejectsSQL(
		db,
		"23514",
		"UPDATE public.leads SET phone_normalized='+15550100103' WHERE id=$1",
		[f.leadId],
	);
	assert.deepEqual(await snapshot(db, f.leadId), before);
	const third = await appointment(db, f);
	await assert.rejects(
		db.query(occupy, [
			f.tenantId,
			third,
			f.calendarMappingId,
			new Date(start + 7200000),
		]),
		{
			code: "23514",
			constraint: "agenda_phone_quota",
		},
	);
});
