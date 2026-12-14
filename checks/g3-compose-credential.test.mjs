import assert from "node:assert/strict";
import { createHash, createHmac, randomUUID } from "node:crypto";
import test from "node:test";
import Fastify from "fastify";
import pg from "pg";
import { registrarEnvelope } from "../dist/api/envelope.js";
import { createCadastroFixture } from "./g2/fixtures.mjs";

const environment = "local";
const primaryId = "primary";
const secondaryId = "secondary";
const envName = (keyId) =>
	`NEXUS_ENVELOPE_SECRET__LOCAL__N8N__${keyId.toUpperCase()}`;
const hasDatabase = ["PGHOST", "PGDATABASE", "PGUSER", "PGPASSWORD"].every(
	(name) => Boolean(process.env[name]),
);

function secret(keyId) {
	const encoded = process.env[envName(keyId)];
	assert.match(encoded ?? "", /^[A-Za-z0-9+/]{43}=$/);
	const bytes = Buffer.from(encoded, "base64");
	assert.equal(bytes.length, 32);
	assert.equal(bytes.toString("base64"), encoded);
	return bytes;
}

function signedRequest(keyId, key, requestId = randomUUID()) {
	const body = "{}";
	const issuedAt = Math.floor(Date.now() / 1000);
	const correlationId = randomUUID();
	const canonical = [
		"1",
		keyId,
		"POST",
		"/api/interna/identidade",
		String(issuedAt),
		String(issuedAt + 60),
		requestId,
		correlationId,
		"",
		createHash("sha256").update(body).digest("hex"),
	].join("\n");
	return {
		method: "POST",
		url: "/api/interna/identidade",
		payload: body,
		headers: {
			"content-type": "application/json",
			"x-nexus-version": "1",
			"x-nexus-key-id": keyId,
			"x-nexus-issued-at": String(issuedAt),
			"x-nexus-expires-at": String(issuedAt + 60),
			"x-nexus-request-id": requestId,
			"x-nexus-correlation-id": correlationId,
			"x-nexus-operation-id": "",
			"x-nexus-signature": createHmac("sha256", key)
				.update(canonical)
				.digest("hex"),
		},
	};
}

test("Compose local: chaves geradas autenticam o verificador e permitem rotação", {
	skip:
		!hasDatabase ||
		!process.env[envName(primaryId)] ||
		!process.env[envName(secondaryId)],
}, async (t) => {
	const pool = new pg.Pool({ connectionTimeoutMillis: 5000 });
	const app = Fastify({ logger: false });
	registrarEnvelope(app, pool, environment);
	await app.ready();
	t.after(async () => {
		await app.close();
		await pool.end();
	});

	const primary = secret(primaryId);
	const secondary = secret(secondaryId);
	assert.notDeepEqual(primary, secondary);
	for (const other of ["INTEGRACAO", "STAGING", "PRODUCAO"]) {
		for (const keyId of ["PRIMARY", "SECONDARY"]) {
			assert.equal(
				process.env[`NEXUS_ENVELOPE_SECRET__${other}__N8N__${keyId}`],
				"",
			);
		}
	}

	const scope = await createCadastroFixture(pool);
	const executorId = "n8n";
	await pool.query(
		`INSERT INTO nexus.envelope_executors
		 (environment, executor_id, tenant_id, channel_account_id)
		 VALUES ($1,$2,$3,$4)`,
		[environment, executorId, scope.tenantId, scope.channelAccountId],
	);
	for (const keyId of [primaryId, secondaryId]) {
		await pool.query(
			`INSERT INTO nexus.envelope_credentials
			 (environment, key_id, executor_id, valid_from)
			 VALUES ($1,$2,$3,clock_timestamp() - interval '1 minute')`,
			[environment, keyId, executorId],
		);
	}

	const authorize = async (keyId, key) => app.inject(signedRequest(keyId, key));
	const oldKey = await authorize(primaryId, primary);
	assert.equal(oldKey.statusCode, 200, oldKey.body);
	assert.equal(oldKey.json().tenant_id, scope.tenantId);
	assert.equal(oldKey.json().channel_account_id, scope.channelAccountId);
	assert.doesNotMatch(oldKey.body, /[A-Za-z0-9+/]{43}=/);

	const newKey = await authorize(secondaryId, secondary);
	assert.equal(newKey.statusCode, 200, newKey.body);
	await pool.query(
		`UPDATE nexus.envelope_credentials
		 SET revoked_at=clock_timestamp()
		 WHERE environment=$1 AND executor_id=$2 AND key_id=$3`,
		[environment, executorId, primaryId],
	);
	assert.equal((await authorize(primaryId, primary)).statusCode, 401);
	assert.equal((await authorize(secondaryId, secondary)).statusCode, 200);
});
