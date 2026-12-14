import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { isAbsolute } from "node:path";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type pg from "pg";

const path = "/api/interna/identidade";
const maxWindowSeconds = 300;
const bodyLimit = 64 * 1024;
const environments = new Set(["local", "integracao", "staging", "producao"]);
const headerNames = [
	"x-nexus-version",
	"x-nexus-key-id",
	"x-nexus-issued-at",
	"x-nexus-expires-at",
	"x-nexus-request-id",
	"x-nexus-correlation-id",
	"x-nexus-operation-id",
	"x-nexus-signature",
] as const;

type EnvelopeHeaders = Record<(typeof headerNames)[number], string>;
type Credential = {
	executor_id: string;
	tenant_id: string;
	channel_account_id: string;
	valid_from: Date;
	valid_until: Date | null;
	revoked_at: Date | null;
	tenant_status: string;
	account_status: string;
};
type CredentialKey = {
	executor_id: string;
	key_id: string;
};

export type EnvelopeCommandContext = {
	tenantId: string;
	channelAccountId: string;
	executorId: string;
	keyId: string;
	requestId: string;
	correlationId: string;
	operationId: string;
	body: unknown;
};

export type EnvelopeCommandResult = {
	statusCode: number;
	body: Record<string, unknown>;
};

export type EnvelopeCommandHandler = (
	client: pg.PoolClient,
	context: EnvelopeCommandContext,
) => Promise<EnvelopeCommandResult>;
function readHeaders(request: FastifyRequest): EnvelopeHeaders | null {
	const found = new Map<string, string[]>();
	for (let index = 0; index < request.raw.rawHeaders.length; index += 2) {
		const name = request.raw.rawHeaders[index].toLowerCase();
		if (!(headerNames as readonly string[]).includes(name)) continue;
		const values = found.get(name) ?? [];
		values.push(request.raw.rawHeaders[index + 1]);
		found.set(name, values);
	}
	const result: Partial<EnvelopeHeaders> = {};
	for (const name of headerNames) {
		const values = found.get(name);
		if (values?.length !== 1) return null;
		result[name] = values[0];
	}
	return result as EnvelopeHeaders;
}

function validToken(value: string): boolean {
	return /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value);
}

function epoch(value: string): number | null {
	if (!/^(0|[1-9][0-9]{0,11})$/.test(value)) return null;
	const parsed = Number(value);
	return Number.isSafeInteger(parsed) ? parsed : null;
}

function secretReference(
	ambiente: string,
	executor: string,
	keyId: string,
): string | null {
	if (
		!/^([a-z][a-z0-9]{0,31})$/.test(executor) ||
		!/^([a-z][a-z0-9]{0,31})$/.test(keyId)
	) {
		return null;
	}
	return `NEXUS_ENVELOPE_SECRET__${ambiente.toUpperCase()}__${executor.toUpperCase()}__${keyId.toUpperCase()}`;
}

async function loadSecret(reference: string): Promise<Buffer | null> {
	const direct = process.env[reference];
	const file = process.env[`${reference}_FILE`];
	if ((direct === undefined) === (file === undefined)) return null;
	let encoded: string;
	if (file !== undefined) {
		if (!isAbsolute(file)) return null;
		try {
			const contents = await readFile(file);
			if (contents.length > 128) return null;
			encoded = contents.toString("ascii").replace(/\r?\n$/, "");
		} catch {
			return null;
		}
	} else {
		encoded = direct as string;
	}
	if (!/^[A-Za-z0-9+/]{43}=$/.test(encoded)) return null;
	const key = Buffer.from(encoded, "base64");
	if (key.length !== 32 || key.toString("base64") !== encoded) return null;
	return key;
}

async function loadActiveSecrets(
	client: pg.PoolClient,
	ambiente: string,
	now: number,
): Promise<Map<string, Buffer> | null> {
	const result = await client.query<CredentialKey>(
		`SELECT executor_id, key_id
		   FROM nexus.envelope_credentials
		  WHERE environment = $1 AND revoked_at IS NULL
	    AND valid_from <= to_timestamp($2)
	    AND (valid_until IS NULL OR valid_until > to_timestamp($2))
	  FOR SHARE`,
		[ambiente, now],
	);
	const secrets = new Map<string, Buffer>();
	const fingerprints = new Set<string>();
	for (const row of result.rows) {
		const reference = secretReference(ambiente, row.executor_id, row.key_id);
		const secret = reference ? await loadSecret(reference) : null;
		if (!secret) return null;
		const fingerprint = createHash("sha256").update(secret).digest("hex");
		if (fingerprints.has(fingerprint)) return null;
		fingerprints.add(fingerprint);
		secrets.set(row.key_id, secret);
	}
	return secrets;
}

function verifySignature(
	secret: Buffer,
	headers: EnvelopeHeaders,
	body: Buffer,
): boolean {
	if (!/^[a-f0-9]{64}$/.test(headers["x-nexus-signature"])) return false;
	const bodyHash = createHash("sha256").update(body).digest("hex");
	const canonical = [
		headers["x-nexus-version"],
		headers["x-nexus-key-id"],
		"POST",
		path,
		headers["x-nexus-issued-at"],
		headers["x-nexus-expires-at"],
		headers["x-nexus-request-id"],
		headers["x-nexus-correlation-id"],
		headers["x-nexus-operation-id"],
		bodyHash,
	].join("\n");
	const expected = createHmac("sha256", secret)
		.update(canonical, "utf8")
		.digest();
	const supplied = Buffer.from(headers["x-nexus-signature"], "hex");
	return (
		supplied.length === expected.length && timingSafeEqual(supplied, expected)
	);
}

function validJsonBody(body: Buffer): boolean {
	const text = body.toString("utf8");
	if (!Buffer.from(text, "utf8").equals(body)) return false;
	try {
		JSON.parse(text);
		return true;
	} catch {
		return false;
	}
}

function validContentType(value: string | undefined): boolean {
	return (
		typeof value === "string" &&
		/^application\/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?$/i.test(
			value,
		)
	);
}

function identityReply(reply: FastifyReply, status: number, error: string) {
	return reply.code(status).send({ error });
}

export function registrarEnvelope(
	app: FastifyInstance,
	pool: pg.Pool,
	ambiente: string,
	commandHandler?: EnvelopeCommandHandler,
): void {
	if (!environments.has(ambiente)) {
		throw new Error("Ambiente inválido para o envelope.");
	}
	const bodies = new WeakMap<FastifyRequest, Buffer>();
	app.register(async (scope) => {
		scope.addHook("onRequest", async (_request, reply) => {
			reply.header("cache-control", "private, no-store");
			reply.header("pragma", "no-cache");
		});
		scope.removeContentTypeParser("application/json");
		scope.addContentTypeParser(
			"application/json",
			{ parseAs: "buffer", bodyLimit },
			(request, body, done) => {
				if (!Buffer.isBuffer(body)) {
					done(new Error("Corpo inválido."));
					return;
				}
				bodies.set(request, body);
				done(null, body);
			},
		);
		scope.post(path, async (request, reply) => {
			if (
				request.raw.url !== path ||
				!validContentType(request.headers["content-type"])
			) {
				return identityReply(reply, 400, "envelope_invalid");
			}
			const headers = readHeaders(request);
			const body = bodies.get(request);
			if (
				!headers ||
				!body ||
				headers["x-nexus-version"] !== "1" ||
				!/^([a-z][a-z0-9]{0,31})$/.test(headers["x-nexus-key-id"]) ||
				!validToken(headers["x-nexus-request-id"]) ||
				!validToken(headers["x-nexus-correlation-id"]) ||
				(headers["x-nexus-operation-id"] !== "" &&
					(!validToken(headers["x-nexus-operation-id"]) || !commandHandler)) ||
				!validJsonBody(body)
			) {
				return identityReply(reply, 400, "envelope_invalid");
			}
			const issuedAt = epoch(headers["x-nexus-issued-at"]);
			const expiresAt = epoch(headers["x-nexus-expires-at"]);
			if (
				issuedAt === null ||
				expiresAt === null ||
				expiresAt <= issuedAt ||
				expiresAt - issuedAt > maxWindowSeconds
			) {
				return identityReply(reply, 401, "envelope_rejected");
			}

			let client: pg.PoolClient | undefined;
			let inTransaction = false;
			try {
				client = await pool.connect();
				await client.query("BEGIN");
				inTransaction = true;
				const credentialResult = await client.query<Credential>(
					`SELECT credential.executor_id, executor.tenant_id,
					        executor.channel_account_id, credential.valid_from,
					        credential.valid_until, credential.revoked_at,
					        tenant.status AS tenant_status, account.status AS account_status
					   FROM nexus.envelope_credentials AS credential
					   JOIN nexus.envelope_executors AS executor
					     ON (executor.environment, executor.executor_id) =
					        (credential.environment, credential.executor_id)
					   JOIN public.tenants AS tenant ON tenant.id = executor.tenant_id
					   JOIN public.channel_accounts AS account
					     ON (account.tenant_id, account.id) =
					        (executor.tenant_id, executor.channel_account_id)
					  WHERE credential.environment = $1 AND credential.key_id = $2
					  FOR SHARE OF credential, executor, tenant, account`,
					[ambiente, headers["x-nexus-key-id"]],
				);
				const credential = credentialResult.rows[0];
				const clock = await client.query<{ now_epoch: string }>(
					"SELECT floor(extract(epoch FROM clock_timestamp()))::bigint::text AS now_epoch",
				);
				const now = Number(clock.rows[0].now_epoch);
				if (
					!credential ||
					credential.revoked_at !== null ||
					credential.tenant_status !== "active" ||
					credential.account_status !== "active" ||
					credential.valid_from.getTime() / 1000 > now ||
					(credential.valid_until !== null &&
						credential.valid_until.getTime() / 1000 <= now) ||
					issuedAt > now ||
					issuedAt < credential.valid_from.getTime() / 1000 ||
					expiresAt <= now
				) {
					await client.query("ROLLBACK");
					inTransaction = false;
					return identityReply(reply, 401, "envelope_rejected");
				}

				const activeSecrets = await loadActiveSecrets(client, ambiente, now);
				if (!activeSecrets) {
					await client.query("ROLLBACK");
					inTransaction = false;
					return identityReply(reply, 503, "temporarily_unavailable");
				}
				const secret = activeSecrets.get(headers["x-nexus-key-id"]);
				if (!secret || !verifySignature(secret, headers, body)) {
					await client.query("ROLLBACK");
					inTransaction = false;
					return identityReply(reply, 401, "envelope_rejected");
				}

				await client.query(
					`DELETE FROM nexus.envelope_request_receipts
					  WHERE environment = $1 AND executor_id = $2 AND request_id = $3
					    AND expires_at <= floor(extract(epoch FROM clock_timestamp()))::bigint`,
					[ambiente, credential.executor_id, headers["x-nexus-request-id"]],
				);
				const receipt = await client.query(
					`INSERT INTO nexus.envelope_request_receipts
						(environment, executor_id, request_id, key_id, expires_at)
					 VALUES ($1,$2,$3,$4,$5)
					 ON CONFLICT (environment, executor_id, request_id) DO NOTHING
					 RETURNING request_id`,
					[
						ambiente,
						credential.executor_id,
						headers["x-nexus-request-id"],
						headers["x-nexus-key-id"],
						expiresAt,
					],
				);
				if (receipt.rowCount !== 1) {
					await client.query("ROLLBACK");
					inTransaction = false;
					return identityReply(reply, 409, "request_replayed");
				}
				const consumedAt = await client.query<{ now_epoch: string }>(
					"SELECT floor(extract(epoch FROM clock_timestamp()))::bigint::text AS now_epoch",
				);
				const consumedEpoch = Number(consumedAt.rows[0].now_epoch);
				if (
					consumedEpoch >= expiresAt ||
					issuedAt > consumedEpoch ||
					issuedAt < credential.valid_from.getTime() / 1000 ||
					credential.valid_from.getTime() / 1000 > consumedEpoch ||
					(credential.valid_until !== null &&
						credential.valid_until.getTime() / 1000 <= consumedEpoch)
				) {
					await client.query("ROLLBACK");
					inTransaction = false;
					return identityReply(reply, 401, "envelope_rejected");
				}

				let result: EnvelopeCommandResult = {
					statusCode: 200,
					body: {
						version: 1,
						environment: ambiente,
						executor_id: credential.executor_id,
						tenant_id: credential.tenant_id,
						channel_account_id: credential.channel_account_id,
					},
				};
				if (headers["x-nexus-operation-id"] !== "") {
					if (!commandHandler) {
						await client.query("ROLLBACK");
						inTransaction = false;
						return identityReply(reply, 400, "envelope_invalid");
					}
					const commandBody = JSON.parse(body.toString("utf8")) as unknown;
					if (
						typeof commandBody !== "object" ||
						commandBody === null ||
						Array.isArray(commandBody)
					) {
						await client.query("ROLLBACK");
						inTransaction = false;
						return identityReply(reply, 400, "command_invalid");
					}
					result = await commandHandler(client, {
						tenantId: credential.tenant_id,
						channelAccountId: credential.channel_account_id,
						executorId: credential.executor_id,
						keyId: headers["x-nexus-key-id"],
						requestId: headers["x-nexus-request-id"],
						correlationId: headers["x-nexus-correlation-id"],
						operationId: headers["x-nexus-operation-id"],
						body: commandBody,
					});
				}
				await client.query("COMMIT");
				inTransaction = false;
				return reply.code(result.statusCode).send(result.body);
			} catch {
				if (inTransaction && client) {
					try {
						await client.query("ROLLBACK");
					} catch {
						// Keep database diagnostics and key material out of the response.
					}
				}
				return identityReply(reply, 503, "temporarily_unavailable");
			} finally {
				client?.release();
			}
		});
	});
}
