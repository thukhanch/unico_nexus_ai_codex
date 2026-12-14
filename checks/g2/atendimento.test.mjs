import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import pg from "pg";
import { createCadastroFixture } from "./fixtures.mjs";

async function connect(t) {
	const client = new pg.Client({
		connectionTimeoutMillis: 5000,
		statement_timeout: 10000,
	});
	t.after(() => client.end());
	await client.connect();
	return client;
}

async function row(client, sql, parameters) {
	const result = await client.query(sql, parameters);
	assert.equal(result.rowCount, 1);
	return result.rows[0];
}

async function transaction(client, operation) {
	await client.query("BEGIN");
	try {
		const result = await operation(client);
		await client.query("COMMIT");
		return result;
	} catch (error) {
		await client.query("ROLLBACK");
		throw error;
	}
}

async function concurrentTransactions(clients, operation) {
	const ready = clients.map(() => Promise.withResolvers());
	return Promise.allSettled(
		clients.map((client, index) =>
			transaction(client, async () => {
				ready[index].resolve();
				await Promise.all(ready.map(({ promise }) => promise));
				return operation(client);
			}).catch((error) => {
				ready[index].reject(error);
				throw error;
			}),
		),
	);
}

async function observeLock(holder, waitingPid, query) {
	let finished = false;
	const settled = query
		.then(
			(result) => ({ result }),
			(error) => ({ error }),
		)
		.finally(() => {
			finished = true;
		});
	const deadline = performance.now() + 4000;
	while (performance.now() < deadline && !finished) {
		const { blocked } = await row(
			holder,
			"SELECT pg_backend_pid() = ANY (pg_blocking_pids($1)) AS blocked",
			[waitingPid],
		);
		if (blocked) return { blocked, settled };
		await delay(10);
	}
	return { blocked: false, settled };
}

function assignToBatch(client, tenantId, messageId, batchId) {
	return client.query(
		`UPDATE public.messages SET batch_id = $3, status = 'batched'
		 WHERE tenant_id = $1 AND id = $2`,
		[tenantId, messageId, batchId],
	);
}

function conversation(client, { tenantId, channelAccountId, leadId }) {
	return row(
		client,
		`INSERT INTO public.conversations (tenant_id, channel_account_id, lead_id)
		 VALUES ($1,$2,$3)
		 ON CONFLICT (tenant_id, channel_account_id, lead_id) WHERE status <> 'closed'
		 DO UPDATE SET updated_at = conversations.updated_at RETURNING id`,
		[tenantId, channelAccountId, leadId],
	);
}

function batch(client, tenantId, conversationId) {
	return row(
		client,
		`INSERT INTO public.processing_batches
		 (tenant_id, conversation_id, process_after, correlation_id)
		 VALUES ($1,$2,clock_timestamp(),$3) RETURNING id`,
		[tenantId, conversationId, randomUUID()],
	);
}

function inbound(client, scope, conversationId, externalId, batchId = null) {
	return row(
		client,
		`INSERT INTO public.messages
		 (tenant_id, channel_account_id, conversation_id, external_message_id, batch_id,
		  direction, message_type, content, received_at, status, correlation_id)
		 VALUES ($1,$2,$3,$4,$5,'inbound','text','Entrada fictícia',now(),
		  CASE WHEN $5::uuid IS NULL THEN 'received' ELSE 'batched' END,$6)
		 RETURNING id`,
		[
			scope.tenantId,
			scope.channelAccountId,
			conversationId,
			externalId,
			batchId,
			randomUUID(),
		],
	);
}

function outbound(client, scope, conversationId, sendKey, origin = "agent") {
	return row(
		client,
		`INSERT INTO public.messages
		 (tenant_id, channel_account_id, conversation_id, direction, origin, recipient_kind,
		  recipient_source_id, purpose, local_send_key, message_type, status, correlation_id)
		 VALUES ($1,$2,$3,'outbound',$4,'contact','destino-ficticio','reply',$5,'text','pending',$6)
		 RETURNING id`,
		[
			scope.tenantId,
			scope.channelAccountId,
			conversationId,
			origin,
			sendKey,
			randomUUID(),
		],
	);
}

async function capture(client, scope, externalId, name = "Contato fictício") {
	const { leadId } = await row(
		client,
		'SELECT public.capture_lead($1,$2,$3,$4,$5) AS "leadId"',
		[scope.tenantId, scope.channelAccountId, externalId, "+12025550123", name],
	);
	if (leadId === null) return null;
	const { id: conversationId } = await conversation(client, {
		...scope,
		leadId,
	});
	const { id: messageId } = await inbound(
		client,
		scope,
		conversationId,
		externalId,
	);
	return { leadId, conversationId, messageId };
}

function claimBatch(client, tenantId, batchId) {
	return row(
		client,
		`SELECT public.claim_processing_batch($1,$2,'2 minutes') AS attempt`,
		[tenantId, batchId],
	);
}

function completeBatch(client, tenantId, batchId, attemptId, sendKey) {
	return row(
		client,
		`SELECT public.complete_processing_batch(
		 $1,$2,$3,'reply',$4,'destino-ficticio','Resposta fictícia') AS changed`,
		[tenantId, batchId, attemptId, sendKey],
	);
}

function claimOutbound(client, tenantId, messageId) {
	return row(
		client,
		`SELECT public.claim_outbound_message($1,$2,'2 minutes') AS attempt`,
		[tenantId, messageId],
	);
}

test("reentrega simultânea e após eliminação preserva o escopo e só recaptura evento novo", async (t) => {
	const first = await connect(t);
	const second = await connect(t);
	const a = await createCadastroFixture(first);
	const b = await createCadastroFixture(first);
	const event = randomUUID();

	const race = await concurrentTransactions([first, second], (client) =>
		capture(client, a, event),
	);
	const winners = race.filter(({ status }) => status === "fulfilled");
	const rejected = race.filter(({ status }) => status === "rejected");
	assert.equal(winners.length, 1);
	assert.equal(rejected.length, 1);
	assert.equal(rejected[0].reason.code, "23505");

	const capturedA = winners[0].value;
	const capturedB = await transaction(first, (client) =>
		capture(client, b, event),
	);
	assert.notEqual(capturedA.leadId, capturedB.leadId);
	await assert.rejects(
		transaction(first, (client) =>
			capture(client, a, event, "Alteração indevida"),
		),
		{ code: "23505" },
	);

	const active = new Map([
		[a.tenantId, capturedA],
		[b.tenantId, capturedB],
	]);
	const { id: batchId } = await batch(
		first,
		a.tenantId,
		capturedA.conversationId,
	);
	await first.query(
		"UPDATE public.messages SET batch_id = $1, status = 'batched' WHERE id = $2",
		[batchId, capturedA.messageId],
	);

	for (const [scope, other] of [
		[a, b],
		[b, a],
	]) {
		const captured = active.get(scope.tenantId);
		const result = await first.query(
			"DELETE FROM public.leads WHERE tenant_id = $1 AND id = $2",
			[scope.tenantId, captured.leadId],
		);
		assert.equal(result.rowCount, 1);
		assert.equal(
			await transaction(first, (client) => capture(client, scope, event)),
			null,
		);
		assert.equal(
			(
				await first.query("SELECT id FROM public.messages WHERE id = $1", [
					captured.messageId,
				])
			).rowCount,
			0,
		);
		assert.deepEqual(
			await row(
				first,
				`SELECT lead_id, message_recorded FROM public.inbound_event_receipts
				 WHERE tenant_id = $1 AND channel_account_id = $2
				  AND event_digest = sha256(convert_to($3,'UTF8'))`,
				[scope.tenantId, scope.channelAccountId, event],
			),
			{ lead_id: null, message_recorded: true },
		);
		const recaptured = await transaction(first, (client) =>
			capture(client, scope, randomUUID()),
		);
		assert.notEqual(recaptured.leadId, captured.leadId);
		assert.notEqual(recaptured.conversationId, captured.conversationId);
		await assert.rejects(
			inbound(first, scope, recaptured.conversationId, event),
			{
				code: "23505",
			},
		);
		active.set(scope.tenantId, recaptured);
		const survivor = active.get(other.tenantId);
		assert.deepEqual(
			await row(
				first,
				`SELECT leads.id, leads.name, messages.id AS message_id,
				        capture.capture_origin_id,
				        to_jsonb(leads) = to_jsonb(capture) - 'capture_origin_id' AS mirror_matches
				 FROM public.leads
				 JOIN nexus.lead_captures capture USING (id)
				 JOIN public.conversations ON conversations.lead_id = leads.id
				 JOIN public.messages ON messages.conversation_id = conversations.id
				 WHERE leads.tenant_id = $1 AND leads.phone_normalized = '+12025550123'`,
				[other.tenantId],
			),
			{
				id: survivor.leadId,
				name: "Contato fictício",
				message_id: survivor.messageId,
				capture_origin_id: other.channelAccountId,
				mirror_matches: true,
			},
		);
	}
});

test("FKs recusam conta, conversa, lote e lead divergentes", async (t) => {
	const client = await connect(t);
	const a = await createCadastroFixture(client);
	const b = await createCadastroFixture(client);
	const { id: conversationA } = await conversation(client, a);
	const { id: conversationB } = await conversation(client, b);
	const { id: batchA } = await batch(client, a.tenantId, conversationA);
	const { id: batchB } = await batch(client, b.tenantId, conversationB);
	const secondAccount = randomUUID();
	await client.query(
		`INSERT INTO public.channel_accounts (id,tenant_id,provider,instance_name,credential_ref)
		 VALUES ($1,$2,'evolution',$3,'fixture-ref')`,
		[secondAccount, a.tenantId, secondAccount],
	);
	await assert.rejects(
		conversation(client, { ...a, channelAccountId: secondAccount }),
		{
			code: "23503",
		},
	);
	await assert.rejects(conversation(client, { ...a, leadId: b.leadId }), {
		code: "23503",
	});
	await assert.rejects(inbound(client, a, conversationB, randomUUID()), {
		code: "23503",
	});
	await assert.rejects(
		inbound(
			client,
			{ ...a, channelAccountId: secondAccount },
			conversationA,
			randomUUID(),
		),
		{ code: "23503" },
	);
	await assert.rejects(
		inbound(client, a, conversationA, randomUUID(), batchB),
		{
			code: "23503",
		},
	);

	await client.query(
		"UPDATE public.conversations SET status = 'closed' WHERE id = $1",
		[conversationA],
	);
	const { id: newerConversation } = await conversation(client, a);
	await assert.rejects(
		inbound(client, a, newerConversation, randomUUID(), batchA),
		{
			code: "23503",
		},
	);
	assert.ok((await inbound(client, a, newerConversation, randomUUID())).id);
});

test("admissão concorrente espera a posse e recusa novos membros no lote assumido", async (t) => {
	const claimant = await connect(t);
	const admission = await connect(t);
	const { pid } = await row(admission, "SELECT pg_backend_pid() AS pid");
	const scope = await createCadastroFixture(claimant);
	const { tenantId } = scope;
	const { id: conversationId } = await conversation(claimant, scope);
	const { id: batchId } = await batch(claimant, tenantId, conversationId);
	const { id: memberId } = await inbound(
		claimant,
		scope,
		conversationId,
		randomUUID(),
		batchId,
	);
	const { id: deferredId } = await inbound(
		claimant,
		scope,
		conversationId,
		randomUUID(),
	);
	const lateEvent = randomUUID();

	const { attempt, blocked, settled } = await transaction(
		claimant,
		async (client) => {
			const { attempt } = await claimBatch(client, tenantId, batchId);
			assert.ok(attempt);
			return {
				attempt,
				...(await observeLock(
					client,
					pid,
					inbound(admission, scope, conversationId, lateEvent, batchId),
				)),
			};
		},
	);

	const { error } = await settled;
	assert.equal(
		error?.code,
		"23514",
		"INSERT concorrente deve recusar o lote assumido",
	);
	assert.ok(blocked, "INSERT deve aguardar a decisão da outra transação");
	await assert.rejects(
		assignToBatch(admission, tenantId, deferredId, batchId),
		{
			code: "23514",
		},
	);
	const { id: nextBatchId } = await batch(claimant, tenantId, conversationId);
	await assert.rejects(
		assignToBatch(admission, tenantId, memberId, nextBatchId),
		{
			code: "23514",
		},
	);
	assert.deepEqual(
		await completeBatch(claimant, tenantId, batchId, attempt, randomUUID()),
		{
			changed: true,
		},
	);
	assert.equal(
		(await assignToBatch(admission, tenantId, deferredId, nextBatchId))
			.rowCount,
		1,
	);
	assert.ok(
		(await inbound(admission, scope, conversationId, lateEvent, nextBatchId))
			.id,
	);
	assert.deepEqual(
		await row(
			claimant,
			"SELECT batch_id, status FROM public.messages WHERE id = $1",
			[memberId],
		),
		{ batch_id: batchId, status: "processed" },
	);
});

test("posse concorrente espera a admissão e processa todos os membros confirmados", async (t) => {
	const admission = await connect(t);
	const claimant = await connect(t);
	const { pid } = await row(claimant, "SELECT pg_backend_pid() AS pid");
	const scope = await createCadastroFixture(admission);
	const { tenantId } = scope;
	const { id: conversationId } = await conversation(admission, scope);
	const { id: batchId } = await batch(admission, tenantId, conversationId);
	const { id: initialId } = await inbound(
		admission,
		scope,
		conversationId,
		randomUUID(),
		batchId,
	);
	const { id: newMemberId } = await inbound(
		admission,
		scope,
		conversationId,
		randomUUID(),
	);

	const { blocked, settled } = await transaction(admission, async (client) => {
		assert.equal(
			(await assignToBatch(client, tenantId, newMemberId, batchId)).rowCount,
			1,
		);
		return observeLock(client, pid, claimBatch(claimant, tenantId, batchId));
	});

	const { result, error } = await settled;
	assert.ifError(error);
	assert.ok(result.attempt);
	const members = await claimant.query(
		`SELECT id, status FROM public.messages WHERE tenant_id = $1 AND batch_id = $2
		 AND direction = 'inbound' ORDER BY id`,
		[tenantId, batchId],
	);
	assert.deepEqual(
		members.rows,
		[initialId, newMemberId].sort().map((id) => ({ id, status: "processing" })),
	);
	assert.ok(blocked, "posse deve aguardar o commit da admissão");
	assert.deepEqual(
		await completeBatch(
			claimant,
			tenantId,
			batchId,
			result.attempt,
			randomUUID(),
		),
		{ changed: true },
	);
});

test("snapshot anterior à admissão exige retry da posse em REPEATABLE READ", async (t) => {
	const admission = await connect(t);
	const claimant = await connect(t);
	const scope = await createCadastroFixture(admission);
	const { tenantId } = scope;
	const { id: conversationId } = await conversation(admission, scope);
	const { id: batchId } = await batch(admission, tenantId, conversationId);
	const { id: messageId } = await inbound(
		admission,
		scope,
		conversationId,
		randomUUID(),
	);

	await claimant.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
	try {
		await row(
			claimant,
			"SELECT id FROM public.processing_batches WHERE id = $1",
			[batchId],
		);
		assert.equal(
			(await assignToBatch(admission, tenantId, messageId, batchId)).rowCount,
			1,
		);
		await assert.rejects(claimBatch(claimant, tenantId, batchId), {
			code: "40001",
		});
	} finally {
		await claimant.query("ROLLBACK");
	}

	assert.ok((await claimBatch(claimant, tenantId, batchId)).attempt);
	assert.deepEqual(
		await row(claimant, "SELECT status FROM public.messages WHERE id = $1", [
			messageId,
		]),
		{ status: "processing" },
	);
});

test("posse expirada é recuperável e só a vigente conclui e prepara a saída", async (t) => {
	const first = await connect(t);
	const second = await connect(t);
	const { tenantId, ...fields } = await createCadastroFixture(first);
	const scope = { tenantId, ...fields };
	const { id: conversationId } = await conversation(first, scope);
	const { id: batchId } = await batch(first, tenantId, conversationId);
	const { id: messageId } = await inbound(
		first,
		scope,
		conversationId,
		randomUUID(),
		batchId,
	);

	const race = await concurrentTransactions([first, second], (client) =>
		claimBatch(client, tenantId, batchId),
	);
	assert.ok(race.every(({ status }) => status === "fulfilled"));
	const attempts = race.map(({ value }) => value.attempt).filter(Boolean);
	assert.equal(attempts.length, 1);
	const [oldAttempt] = attempts;
	const { id: nextBatch } = await batch(first, tenantId, conversationId);
	assert.deepEqual(await claimBatch(second, tenantId, nextBatch), {
		attempt: null,
	});

	await first.query(
		`UPDATE public.processing_batches
		 SET locked_at = clock_timestamp() - interval '2 minutes',
		     lock_expires_at = clock_timestamp() - interval '1 minute'
		 WHERE tenant_id = $1 AND id = $2`,
		[tenantId, batchId],
	);
	const sendKey = randomUUID();
	assert.deepEqual(
		await completeBatch(first, tenantId, batchId, oldAttempt, sendKey),
		{
			changed: false,
		},
	);
	const { attempt: currentAttempt } = await claimBatch(
		second,
		tenantId,
		batchId,
	);
	assert.ok(currentAttempt);
	assert.notEqual(currentAttempt, oldAttempt);
	assert.deepEqual(
		await completeBatch(first, tenantId, batchId, oldAttempt, sendKey),
		{
			changed: false,
		},
	);

	const conflictingKey = randomUUID();
	await outbound(first, scope, conversationId, conflictingKey);
	await assert.rejects(
		completeBatch(second, tenantId, batchId, currentAttempt, conflictingKey),
		{ code: "23505" },
	);
	assert.deepEqual(
		await row(first, "SELECT status FROM public.messages WHERE id = $1", [
			messageId,
		]),
		{ status: "processing" },
	);
	assert.deepEqual(
		await completeBatch(second, tenantId, batchId, currentAttempt, sendKey),
		{
			changed: true,
		},
	);
	assert.deepEqual(
		await completeBatch(second, tenantId, batchId, currentAttempt, sendKey),
		{
			changed: false,
		},
	);
	assert.deepEqual(
		await row(
			first,
			`SELECT batch.status, batch.attempts, source.status AS source_status,
			        outbound.status AS delivery_status
			 FROM public.processing_batches AS batch
			 JOIN public.messages source ON source.id = $2 AND source.batch_id = batch.id
			 JOIN public.messages outbound ON outbound.batch_id = batch.id AND outbound.direction = 'outbound'
			 WHERE batch.id = $1`,
			[batchId, messageId],
		),
		{
			status: "completed",
			attempts: 2,
			source_status: "processed",
			delivery_status: "pending",
		},
	);
	assert.ok((await claimBatch(first, tenantId, nextBatch)).attempt);
});

test("outbox mantém a mesma intenção e exige reconciliação após posse expirada", async (t) => {
	const first = await connect(t);
	const second = await connect(t);
	const a = await createCadastroFixture(first);
	const b = await createCadastroFixture(first);
	const { id: conversationId } = await conversation(first, a);
	const { id: otherConversation } = await conversation(first, b);
	const key = randomUUID();
	const { id: messageId } = await outbound(first, a, conversationId, key);
	await assert.rejects(outbound(first, a, conversationId, key), {
		code: "23505",
	});
	assert.ok((await outbound(first, b, otherConversation, key)).id);
	assert.deepEqual(await claimOutbound(second, b.tenantId, messageId), {
		attempt: null,
	});

	const race = await concurrentTransactions([first, second], (client) =>
		claimOutbound(client, a.tenantId, messageId),
	);
	assert.ok(race.every(({ status }) => status === "fulfilled"));
	const attempts = race.map(({ value }) => value.attempt).filter(Boolean);
	assert.equal(attempts.length, 1);
	const [oldAttempt] = attempts;
	await first.query(
		`UPDATE public.messages SET locked_at = clock_timestamp() - interval '2 minutes',
		 lock_expires_at = clock_timestamp() - interval '1 minute' WHERE id = $1`,
		[messageId],
	);
	assert.deepEqual(
		await row(
			first,
			"SELECT public.expire_outbound_message($1,$2) AS changed",
			[a.tenantId, messageId],
		),
		{ changed: true },
	);
	assert.deepEqual(await claimOutbound(second, a.tenantId, messageId), {
		attempt: null,
	});

	assert.deepEqual(
		await row(
			second,
			"SELECT public.reconcile_outbound_message($1,$2,$3,'pending','ausência fictícia verificada') AS changed",
			[a.tenantId, messageId, oldAttempt],
		),
		{ changed: true },
	);
	const { attempt: newAttempt } = await claimOutbound(
		second,
		a.tenantId,
		messageId,
	);
	assert.ok(newAttempt);
	assert.notEqual(newAttempt, oldAttempt);
	const finishSql =
		"SELECT public.finish_outbound_message($1,$2,$3,'sent',$4) AS changed";
	const receipt = randomUUID();
	assert.deepEqual(
		await row(first, finishSql, [a.tenantId, messageId, oldAttempt, receipt]),
		{ changed: false },
	);
	assert.deepEqual(
		await row(second, finishSql, [a.tenantId, messageId, newAttempt, receipt]),
		{ changed: true },
	);
	assert.deepEqual(
		await row(
			first,
			"SELECT local_send_key, status, external_message_id, attempts FROM public.messages WHERE id = $1",
			[messageId],
		),
		{
			local_send_key: key,
			status: "sent",
			external_message_id: receipt,
			attempts: 2,
		},
	);
});

test("handoff invalida saída automática e preserva a decisão humana", async (t) => {
	const client = await connect(t);
	const scope = await createCadastroFixture(client);
	const { tenantId } = scope;
	const { id: conversationId } = await conversation(client, scope);
	const { id: batchId } = await batch(client, tenantId, conversationId);
	const { id: inboundId } = await inbound(
		client,
		scope,
		conversationId,
		randomUUID(),
		batchId,
	);
	const { attempt } = await claimBatch(client, tenantId, batchId);
	assert.ok(attempt);
	const { id: autoId } = await outbound(
		client,
		scope,
		conversationId,
		randomUUID(),
	);
	const { id: humanId } = await outbound(
		client,
		scope,
		conversationId,
		randomUUID(),
		"human",
	);

	const { id: inflightId } = await outbound(
		client,
		scope,
		conversationId,
		randomUUID(),
	);
	const { attempt: inflightAttempt } = await claimOutbound(
		client,
		tenantId,
		inflightId,
	);
	assert.ok(inflightAttempt);

	const handoffSql = `INSERT INTO public.handoffs
	 (tenant_id, conversation_id, lead_id, reason_code, correlation_id)
	 VALUES ($1,$2,$3,'requested_by_contact',$4) RETURNING id`;
	const { id: handoffId } = await row(client, handoffSql, [
		tenantId,
		conversationId,
		scope.leadId,
		randomUUID(),
	]);
	await assert.rejects(
		client.query(handoffSql, [
			tenantId,
			conversationId,
			scope.leadId,
			randomUUID(),
		]),
		{ code: "23505" },
	);
	assert.deepEqual(
		await completeBatch(client, tenantId, batchId, attempt, randomUUID()),
		{
			changed: false,
		},
	);
	assert.deepEqual(await claimOutbound(client, tenantId, autoId), {
		attempt: null,
	});
	assert.ok((await claimOutbound(client, tenantId, humanId)).attempt);
	assert.deepEqual(
		await row(
			client,
			`SELECT c.mode, b.decision_code, inbound.status AS inbound_status, outbound.status AS outbound_status
			 FROM public.conversations c JOIN public.processing_batches b ON b.conversation_id = c.id
			 JOIN public.messages inbound ON inbound.id = $2
			 JOIN public.messages outbound ON outbound.id = $3 WHERE c.id = $1`,
			[conversationId, inboundId, autoId],
		),
		{
			mode: "human",
			decision_code: "human_mode",
			inbound_status: "ignored",
			outbound_status: "cancelled",
		},
	);
	const resume =
		"UPDATE public.conversations SET status = 'active' WHERE id = $1";
	await assert.rejects(client.query(resume, [conversationId]), {
		code: "23514",
	});
	await transaction(client, async (tx) => {
		await tx.query(
			"UPDATE public.handoffs SET status = 'closed', closed_at = now(), closed_by = $2 WHERE id = $1",
			[handoffId, randomUUID()],
		);
		await tx.query(resume, [conversationId]);
	});
	assert.deepEqual(
		await row(
			client,
			"SELECT public.finish_outbound_message($1,$2,$3,'pending_external') AS changed",
			[tenantId, inflightId, inflightAttempt],
		),
		{ changed: true },
	);
	assert.deepEqual(
		await row(
			client,
			"SELECT public.reconcile_outbound_message($1,$2,$3,'pending','ausência fictícia verificada') AS changed",
			[tenantId, inflightId, inflightAttempt],
		),
		{ changed: true },
	);
	assert.deepEqual(
		await row(client, "SELECT status FROM public.messages WHERE id = $1", [
			inflightId,
		]),
		{ status: "cancelled" },
	);
	assert.deepEqual(await claimOutbound(client, tenantId, inflightId), {
		attempt: null,
	});
});

test("lembretes mantêm revisão, consentimento mantém evidência e auditoria fica correlacionada", async (t) => {
	const client = await connect(t);
	const a = await createCadastroFixture(client);
	const b = await createCadastroFixture(client);
	const { id: appointmentId, revision } = await row(
		client,
		`INSERT INTO public.appointments (tenant_id,lead_id,service_id,idempotency_key)
		 VALUES ($1,$2,$3,$4) RETURNING id, revision`,
		[a.tenantId, a.leadId, a.serviceId, randomUUID()],
	);
	const { id: conversationId } = await conversation(client, a);
	const { id: incoming } = await inbound(
		client,
		a,
		conversationId,
		randomUUID(),
	);
	const { id: outgoing } = await outbound(
		client,
		a,
		conversationId,
		randomUUID(),
	);
	const correlation = randomUUID();
	const reminderSql = `INSERT INTO public.reminders
	 (tenant_id,appointment_id,appointment_revision,reminder_type,scheduled_at,correlation_id,outbound_message_id)
	 VALUES ($1,$2,$3,$6,now(),$4,$5) RETURNING id, appointment_revision`;
	const { id: reminderId, appointment_revision: savedRevision } = await row(
		client,
		reminderSql,
		[a.tenantId, appointmentId, revision, correlation, outgoing, "day_before"],
	);
	assert.equal(savedRevision, revision);
	await assert.rejects(
		client.query(reminderSql, [
			a.tenantId,
			appointmentId,
			revision,
			correlation,
			null,
			"day_before",
		]),
		{ code: "23505" },
	);
	await assert.rejects(
		client.query(reminderSql, [
			b.tenantId,
			appointmentId,
			revision,
			correlation,
			null,
			"day_before",
		]),
		{ code: "23503" },
	);
	await assert.rejects(
		client.query(reminderSql, [
			a.tenantId,
			appointmentId,
			revision,
			correlation,
			incoming,
			"same_day",
		]),
		{ code: "23503" },
	);
	assert.ok(
		(
			await row(client, reminderSql, [
				a.tenantId,
				appointmentId,
				revision,
				correlation,
				null,
				"same_day",
			])
		).id,
	);

	const grant = randomUUID();
	const revoke = randomUUID();
	const consentSql = `INSERT INTO public.consent_records
	 (tenant_id,lead_id,purpose,status,origin,text_version,evidence_id,granted_at,revoked_at)
	 VALUES ($1,$2,'reminder',$3,'contact','fixture-v1',$4,
	   CASE WHEN $3 = 'granted' THEN clock_timestamp() END,
	   CASE WHEN $3 = 'revoked' THEN clock_timestamp() END)`;
	await client.query(consentSql, [a.tenantId, a.leadId, "granted", grant]);
	await assert.rejects(
		client.query(consentSql, [a.tenantId, a.leadId, "revoked", null]),
		{
			code: "23514",
		},
	);
	await assert.rejects(
		client.query(consentSql, [b.tenantId, a.leadId, "revoked", revoke]),
		{
			code: "23503",
		},
	);
	await client.query(consentSql, [a.tenantId, a.leadId, "revoked", revoke]);
	await assert.rejects(
		client.query(consentSql, [a.tenantId, a.leadId, "revoked", revoke]),
		{
			code: "23505",
		},
	);
	assert.deepEqual(
		await row(
			client,
			`SELECT status, evidence_id FROM public.consent_records
			 WHERE tenant_id = $1 AND lead_id = $2 AND purpose = 'reminder'
			 ORDER BY created_at DESC, id DESC LIMIT 1`,
			[a.tenantId, a.leadId],
		),
		{ status: "revoked", evidence_id: revoke },
	);
	assert.deepEqual(
		await row(
			client,
			`INSERT INTO public.audit_events
			 (tenant_id,event_type,entity_type,entity_id,component,result_code,correlation_id)
			 VALUES ($1,'reminder_scheduled','reminder',$2,'test','scheduled',$3)
			 RETURNING tenant_id, entity_id, correlation_id`,
			[a.tenantId, reminderId, correlation],
		),
		{
			tenant_id: a.tenantId,
			entity_id: reminderId,
			correlation_id: correlation,
		},
	);
});
