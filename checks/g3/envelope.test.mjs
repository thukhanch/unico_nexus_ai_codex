import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
	createHash,
	createHmac,
	randomBytes,
	randomInt,
	randomUUID,
} from "node:crypto";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import Fastify from "fastify";
import pg from "pg";
import { registrarEnvelope } from "../../dist/api/envelope.js";
import { createCadastroFixture } from "../g2/fixtures.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const route = "/api/interna/identidade";
const environment = "local";
const pgBin = execFileSync("pg_config", ["--bindir"], {
	encoding: "utf8",
}).trim();
const pgTools = ["initdb", "pg_ctl", "createdb"].map((name) =>
	join(pgBin, name),
);
const canRunPostgres =
	process.getuid?.() !== 0 &&
	pgTools.every((path) => {
		try {
			execFileSync(path, ["--version"], { stdio: "ignore" });
			return true;
		} catch {
			return false;
		}
	});

function run(path, args, options = {}) {
	return execFileSync(path, args, {
		cwd: root,
		encoding: "utf8",
		stdio: ["ignore", "pipe", "pipe"],
		timeout: 30000,
		...options,
	});
}

function envName(executor, keyId, env = environment) {
	return `NEXUS_ENVELOPE_SECRET__${env.toUpperCase()}__${executor.toUpperCase()}__${keyId.toUpperCase()}`;
}

function provisionSecret(executor, keyId, env = environment) {
	const name = envName(executor, keyId, env);
	const original = process.env[name];
	const secret = randomBytes(32);
	process.env[name] = secret.toString("base64");
	return {
		name,
		secret,
		restore() {
			if (original === undefined) delete process.env[name];
			else process.env[name] = original;
		},
	};
}

function sign({
	keyId,
	secret,
	requestId = randomUUID(),
	correlationId = randomUUID(),
	body = "{}",
	issuedAt = Math.floor(Date.now() / 1000),
	expiresAt = issuedAt + 60,
	operationId = "",
	canonicalPath = route,
	signature,
}) {
	const hash = createHash("sha256")
		.update(Buffer.from(body, "utf8"))
		.digest("hex");
	const canonical = [
		"1",
		keyId,
		"POST",
		canonicalPath,
		String(issuedAt),
		String(expiresAt),
		requestId,
		correlationId,
		operationId,
		hash,
	].join("\n");
	return {
		requestId,
		body,
		headers: {
			"content-type": "application/json; charset=utf-8",
			"x-nexus-version": "1",
			"x-nexus-key-id": keyId,
			"x-nexus-issued-at": String(issuedAt),
			"x-nexus-expires-at": String(expiresAt),
			"x-nexus-request-id": requestId,
			"x-nexus-correlation-id": correlationId,
			"x-nexus-operation-id": operationId,
			"x-nexus-signature":
				signature ??
				createHmac("sha256", secret).update(canonical, "utf8").digest("hex"),
		},
	};
}

async function addExecutor(pool, executorId, scope) {
	await pool.query(
		`INSERT INTO nexus.envelope_executors
			(environment, executor_id, tenant_id, channel_account_id)
		 VALUES ($1,$2,$3,$4)`,
		[environment, executorId, scope.tenantId, scope.channelAccountId],
	);
}

async function addCredential(pool, executorId, keyId, validUntil = null) {
	await pool.query(
		`INSERT INTO nexus.envelope_credentials
			(environment, key_id, executor_id, valid_from, valid_until)
	 VALUES ($1,$2,$3,clock_timestamp() - interval '1 minute',$4)`,
		[environment, keyId, executorId, validUntil],
	);
}

test("G3 envelope v1: identidade autenticada, replay, rotação e revogação", {
	timeout: 120000,
	skip: canRunPostgres
		? false
		: "ensaio requer PostgreSQL local e usuário não root",
}, async (t) => {
	const work = await mkdtemp(join(tmpdir(), "nexus-g3-envelope-"));
	const socket = join(work, "socket");
	const data = join(work, "data");
	const port = randomInt(50000, 60000);
	const baseEnv = {
		PATH: `${pgBin}:${process.env.PATH ?? ""}`,
		LC_ALL: "C",
		PGHOST: socket,
		PGPORT: String(port),
		PGUSER: "nexus_api",
		PGDATABASE: "nexus",
	};
	let running = false;
	let pool;
	let app;
	const secrets = [];
	t.after(async () => {
		await app?.close();
		await pool?.end();
		if (running) {
			try {
				run(pgTools[1], ["-D", data, "-m", "immediate", "-w", "stop"], {
					env: baseEnv,
					stdio: "ignore",
				});
			} catch {
				// Best-effort stop for the private disposable cluster.
			}
		}
		for (const secret of secrets) secret.restore();
		await rm(work, { recursive: true, force: true });
	});

	const version = run(pgTools[0], ["--version"]);
	assert.match(version, /PostgreSQL\) 16\./);
	await mkdir(socket, { mode: 0o700 });
	run(
		pgTools[0],
		["-D", data, "--no-locale", "-E", "UTF8", "-U", "nexus_api", "-A", "trust"],
		{
			env: baseEnv,
		},
	);
	run(
		pgTools[1],
		[
			"-D",
			data,
			"-l",
			join(work, "postgres.log"),
			"-o",
			`-c listen_addresses='' -k ${socket} -p ${port}`,
			"-w",
			"start",
		],
		{ env: baseEnv },
	);
	running = true;
	run(
		pgTools[2],
		[
			"-h",
			socket,
			"-p",
			String(port),
			"-U",
			"nexus_api",
			"-O",
			"nexus_api",
			"nexus",
		],
		{
			env: { ...baseEnv, PGDATABASE: "postgres" },
		},
	);
	run(process.execPath, ["banco/migrate.mjs"], { env: baseEnv });

	pool = new pg.Pool({
		host: socket,
		port,
		database: "nexus",
		user: "nexus_api",
		max: 8,
		application_name: "nexus_g3_envelope_test",
		connectionTimeoutMillis: 5000,
		statement_timeout: 15000,
	});
	const scopeA = await createCadastroFixture(pool);
	const scopeB = await createCadastroFixture(pool);
	await addExecutor(pool, "runnera", scopeA);
	await addExecutor(pool, "runnerb", scopeB);
	await addExecutor(pool, "missing", scopeA);
	const keyOld = provisionSecret("runnera", "kold");
	const keyNew = provisionSecret("runnera", "knew");
	const keySpare = provisionSecret("runnera", "kspare");
	const keyB = provisionSecret("runnerb", "kblue");
	const keyMissing = provisionSecret("missing", "knone");
	secrets.push(keyOld, keyNew, keySpare, keyB, keyMissing);
	assert.notDeepEqual(keyOld.secret, keyNew.secret);
	assert.notEqual(envName("runnera", "knew"), envName("runnerb", "knew"));
	assert.notEqual(
		envName("runnera", "knew"),
		envName("runnera", "knew", "staging"),
	);
	assert.notEqual(envName("runnera", "knew"), envName("runnera", "kold"));
	await addCredential(pool, "runnera", "kold", new Date(Date.now() + 300000));
	await addCredential(pool, "runnera", "knew");
	await addCredential(pool, "runnera", "kspare");
	await addCredential(pool, "runnerb", "kblue");
	await addCredential(pool, "missing", "knone");
	await pool.query(
		`INSERT INTO nexus.envelope_executors
			(environment, executor_id, tenant_id, channel_account_id)
		 VALUES ('staging','runnera',$1,$2)`,
		[scopeB.tenantId, scopeB.channelAccountId],
	);
	await pool.query(
		`INSERT INTO nexus.envelope_credentials
			(environment,key_id,executor_id,valid_from)
		 VALUES ('staging','kstage','runnera',clock_timestamp() - interval '1 minute')`,
	);

	app = Fastify({ logger: false });
	registrarEnvelope(app, pool, environment);
	await app.ready();
	const send = (signed, url = route) =>
		app.inject({
			method: "POST",
			url,
			headers: signed.headers,
			payload: signed.body,
		});
	const signedA = (keyId, secret, options = {}) =>
		sign({ keyId, secret, ...options });
	const countReceipts = async (executorId, requestId) => {
		const result = await pool.query(
			`SELECT count(*)::int AS count FROM nexus.envelope_request_receipts
			  WHERE environment=$1 AND executor_id=$2 AND request_id=$3`,
			[environment, executorId, requestId],
		);
		return result.rows[0].count;
	};

	await t.test(
		"bind local retorna apenas identidade ativa derivada do banco",
		async () => {
			const request = signedA("knew", keyNew.secret, { body: "{ }" });
			const result = await send(request);
			assert.equal(result.statusCode, 200, result.body);
			assert.equal(result.headers["cache-control"], "private, no-store");
			assert.equal(result.headers.pragma, "no-cache");
			assert.deepEqual(result.json(), {
				version: 1,
				environment,
				executor_id: "runnera",
				tenant_id: scopeA.tenantId,
				channel_account_id: scopeA.channelAccountId,
			});
		},
	);

	await t.test(
		"assinatura cobre os bytes exatos e falha não consome request_id",
		async () => {
			const requestId = randomUUID();
			const signed = signedA("knew", keyNew.secret, { requestId, body: "{}" });
			const altered = await send({ ...signed, body: "{ }" });
			assert.equal(altered.statusCode, 401);
			assert.equal(altered.headers["cache-control"], "private, no-store");
			assert.equal(await countReceipts("runnera", requestId), 0);
			assert.equal((await send(signed)).statusCode, 200);
		},
	);

	await t.test("body JSON assinado não escolhe tenant nem conta", async () => {
		const request = signedA("knew", keyNew.secret, {
			body: JSON.stringify({ tenant_id: scopeB.tenantId }),
		});
		const response = await send(request);
		assert.equal(response.statusCode, 200, response.body);
		assert.equal(response.json().tenant_id, scopeA.tenantId);
		assert.equal(response.json().channel_account_id, scopeA.channelAccountId);
	});

	await t.test("operação vazia e rota fixa são exigidas", async () => {
		const operation = signedA("knew", keyNew.secret, {
			operationId: randomUUID(),
		});
		assert.equal((await send(operation)).statusCode, 400);
		const withQuery = signedA("knew", keyNew.secret);
		assert.equal(
			(await send(withQuery, `${route}?tenant_id=${scopeB.tenantId}`))
				.statusCode,
			400,
		);
		const wrongCharset = signedA("knew", keyNew.secret);
		wrongCharset.headers["content-type"] =
			"application/json; charset=iso-8859-1";
		assert.notEqual((await send(wrongCharset)).statusCode, 200);
	});

	await t.test(
		"IDs de executor e chave recusam underscore ambíguo",
		async () => {
			await assert.rejects(
				pool.query(
					`INSERT INTO nexus.envelope_executors
					(environment,executor_id,tenant_id,channel_account_id)
				 VALUES ($1,'run_nera',$2,$3)`,
					[environment, scopeA.tenantId, scopeA.channelAccountId],
				),
				(error) => error.code === "23514",
			);
			await assert.rejects(
				pool.query(
					`INSERT INTO nexus.envelope_credentials(environment,key_id,executor_id,valid_from)
				 VALUES ($1,'k_bad','runnera',clock_timestamp())`,
					[environment],
				),
				(error) => error.code === "23514",
			);
		},
	);

	await t.test(
		"request_id repetido entre chaves do executor é replay",
		async () => {
			const requestId = randomUUID();
			const oldKeyCall = signedA("kold", keyOld.secret, { requestId });
			assert.equal((await send(oldKeyCall)).statusCode, 200);
			const rotatedCall = signedA("knew", keyNew.secret, { requestId });
			const replay = await send(rotatedCall);
			assert.equal(replay.statusCode, 409);
			assert.equal(replay.headers["cache-control"], "private, no-store");
		},
	);

	await t.test(
		"mesmo request_id pode pertencer a outro executor, sem cruzar tenant",
		async () => {
			const requestId = randomUUID();
			const a = signedA("knew", keyNew.secret, { requestId });
			const b = sign({ keyId: "kblue", secret: keyB.secret, requestId });
			assert.equal((await send(a)).statusCode, 200);
			const responseB = await send(b);
			assert.equal(responseB.statusCode, 200, responseB.body);
			assert.equal(responseB.json().tenant_id, scopeB.tenantId);
			assert.equal((await send(b)).statusCode, 409);
		},
	);

	await t.test("admissão concorrente consome request_id uma vez", async () => {
		const request = signedA("knew", keyNew.secret);
		const responses = await Promise.all([send(request), send(request)]);
		assert.deepEqual(
			responses.map((response) => response.statusCode).sort(),
			[200, 409],
		);
		assert.equal(await countReceipts("runnera", request.requestId), 1);
	});

	await t.test(
		"validade, assinatura e chave do ambiente são verificadas",
		async () => {
			const now = Math.floor(Date.now() / 1000);
			assert.equal(
				(
					await send(
						signedA("knew", keyNew.secret, {
							issuedAt: now - 301,
							expiresAt: now - 1,
						}),
					)
				).statusCode,
				401,
			);
			assert.equal(
				(
					await send(
						signedA("knew", keyNew.secret, {
							issuedAt: now + 30,
							expiresAt: now + 60,
						}),
					)
				).statusCode,
				401,
			);
			assert.equal(
				(
					await send(
						signedA("knew", keyNew.secret, {
							issuedAt: now,
							expiresAt: now + 301,
						}),
					)
				).statusCode,
				401,
			);
			assert.equal(
				(
					await send(
						signedA("knew", keyNew.secret, { signature: "0".repeat(64) }),
					)
				).statusCode,
				401,
			);
			assert.equal(
				(await send(sign({ keyId: "kstage", secret: randomBytes(32) })))
					.statusCode,
				401,
			);
			const duplicateRequest = signedA("kspare", keySpare.secret);
			process.env[keyB.name] = keySpare.secret.toString("base64");
			assert.equal((await send(duplicateRequest)).statusCode, 503);
			process.env[keyB.name] = keyB.secret.toString("base64");
			assert.equal((await send(duplicateRequest)).statusCode, 200);
			const missing = sign({ keyId: "knone", secret: keyMissing.secret });
			const missingMaterial = process.env[keyMissing.name];
			delete process.env[keyMissing.name];
			assert.equal((await send(missing)).statusCode, 503);
			process.env[keyMissing.name] = missingMaterial;
		},
	);

	await t.test(
		"rotação permite sobreposição; expiração e revogação cortam acesso",
		async () => {
			const overlap = signedA("kold", keyOld.secret);
			assert.equal((await send(overlap)).statusCode, 200);
			await pool.query(
				`UPDATE nexus.envelope_credentials SET valid_until=clock_timestamp() - interval '1 second'
			  WHERE environment=$1 AND key_id='kold'`,
				[environment],
			);
			assert.equal(
				(await send(signedA("kold", keyOld.secret))).statusCode,
				401,
			);
			assert.equal(
				(await send(signedA("knew", keyNew.secret))).statusCode,
				200,
			);
			await pool.query(
				`UPDATE nexus.envelope_credentials SET revoked_at=clock_timestamp()
			  WHERE environment=$1 AND key_id='knew'`,
				[environment],
			);
			assert.equal(
				(await send(signedA("knew", keyNew.secret))).statusCode,
				401,
			);
		},
	);

	await t.test(
		"vínculo do executor não pode ser reatribuído na rotação",
		async () => {
			await assert.rejects(
				pool.query(
					`UPDATE nexus.envelope_executors SET tenant_id=$2, channel_account_id=$3
				  WHERE environment=$1 AND executor_id='runnera'`,
					[environment, scopeB.tenantId, scopeB.channelAccountId],
				),
				(error) => error.code === "23514",
			);
			const rotated = provisionSecret("runnera", "krotate");
			secrets.push(rotated);
			await addCredential(pool, "runnera", "krotate");
			const response = await send(
				sign({ keyId: "krotate", secret: rotated.secret }),
			);
			assert.equal(response.statusCode, 200);
			assert.equal(response.json().tenant_id, scopeA.tenantId);
		},
	);

	await t.test("tenant e conta inativos invalidam credenciais", async () => {
		const scopeKey = provisionSecret("runnerb", "kinactive");
		secrets.push(scopeKey);
		await addCredential(pool, "runnerb", "kinactive");
		await pool.query(
			"UPDATE public.channel_accounts SET status='inactive' WHERE id=$1",
			[scopeB.channelAccountId],
		);
		assert.equal(
			(await send(sign({ keyId: "kinactive", secret: scopeKey.secret })))
				.statusCode,
			401,
		);
		await pool.query(
			"UPDATE public.channel_accounts SET status='active' WHERE id=$1",
			[scopeB.channelAccountId],
		);
		await pool.query(
			"UPDATE public.tenants SET status='inactive' WHERE id=$1",
			[scopeB.tenantId],
		);
		assert.equal(
			(await send(sign({ keyId: "kinactive", secret: scopeKey.secret })))
				.statusCode,
			401,
		);
		await pool.query("UPDATE public.tenants SET status='active' WHERE id=$1", [
			scopeB.tenantId,
		]);
	});

	await t.test(
		"recibo vencido pode ser reaproveitado e removido em lotes",
		async () => {
			const requestId = randomUUID();
			const first = signedA("kspare", keySpare.secret, { requestId });
			assert.equal((await send(first)).statusCode, 200);
			await pool.query(
				`UPDATE nexus.envelope_request_receipts SET expires_at=$3
			  WHERE environment=$1 AND executor_id='runnera' AND request_id=$2`,
				[environment, requestId, Math.floor(Date.now() / 1000) - 10],
			);
			assert.equal(
				(await send(signedA("kspare", keySpare.secret, { requestId })))
					.statusCode,
				200,
			);
			const before = await pool.query(
				"INSERT INTO nexus.envelope_request_receipts(environment,executor_id,request_id,key_id,expires_at) VALUES ($1,'runnera',$2,'kspare',floor(extract(epoch FROM clock_timestamp()))::bigint - 10)",
				[environment, randomUUID()],
			);
			assert.equal(before.rowCount, 1);
			const expiredCount = await pool.query(
				"SELECT count(*)::int AS n FROM nexus.envelope_request_receipts WHERE expires_at <= floor(extract(epoch FROM clock_timestamp()))::bigint",
			);
			const pruned = await pool.query(
				"SELECT nexus.prune_envelope_request_receipts(10)::int AS n",
			);
			assert.ok(pruned.rows[0].n >= 1);
			assert.ok(expiredCount.rows[0].n >= pruned.rows[0].n);
		},
	);

	await t.test(
		"prazo expirado enquanto aguardava lock não consome tentativa",
		async () => {
			const requestId = randomUUID();
			const lockClient = await pool.connect();
			const expiredFixture = await lockClient.query(
				`INSERT INTO nexus.envelope_request_receipts
				(environment,executor_id,request_id,key_id,expires_at)
			 VALUES ($1,'runnera',$2,'kspare',floor(extract(epoch FROM clock_timestamp()))::bigint - 5)
			 RETURNING received_at`,
				[environment, requestId],
			);
			await lockClient.query("BEGIN");
			await lockClient.query(
				`SELECT request_id FROM nexus.envelope_request_receipts
			  WHERE environment=$1 AND executor_id='runnera' AND request_id=$2 FOR UPDATE`,
				[environment, requestId],
			);
			const issuedAt = Math.floor(Date.now() / 1000);
			const expiresAt = issuedAt + 8;
			const pending = send(
				signedA("kspare", keySpare.secret, { requestId, issuedAt, expiresAt }),
			);
			try {
				const deadline = Date.now() + 3000;
				let waiting = false;
				while (Date.now() < deadline) {
					const activity = await pool.query(
						`SELECT EXISTS (
						SELECT 1 FROM pg_stat_activity
						 WHERE application_name='nexus_g3_envelope_test'
						   AND wait_event_type='Lock'
					) AS waiting`,
					);
					if (activity.rows[0].waiting) {
						waiting = true;
						break;
					}
					await new Promise((resolve) => setTimeout(resolve, 20));
				}
				assert.equal(waiting, true, "request chegou ao lock do recibo vencido");
				await new Promise((resolve) =>
					setTimeout(resolve, Math.max(0, expiresAt * 1000 - Date.now() + 500)),
				);
				await lockClient.query("COMMIT");
				const response = await pending;
				assert.equal(response.statusCode, 401);
				const remaining = await pool.query(
					`SELECT received_at, expires_at FROM nexus.envelope_request_receipts
				  WHERE environment=$1 AND executor_id='runnera' AND request_id=$2`,
					[environment, requestId],
				);
				assert.equal(remaining.rowCount, 1);
				assert.equal(
					remaining.rows[0].received_at.getTime(),
					expiredFixture.rows[0].received_at.getTime(),
				);
				assert.ok(remaining.rows[0].expires_at < expiresAt);
			} finally {
				await lockClient.query("ROLLBACK").catch(() => {});
				lockClient.release();
			}
		},
	);

	await t.test("identidade não grava negócio nem segredo", async () => {
		const before = await pool.query(
			`SELECT (SELECT count(*) FROM public.tenants) AS tenants,
			        (SELECT count(*) FROM public.channel_accounts) AS accounts,
			        (SELECT count(*) FROM public.leads) AS leads`,
		);
		const response = await send(signedA("kspare", keySpare.secret));
		assert.equal(response.statusCode, 200);
		const columns = await pool.query(
			`SELECT column_name FROM information_schema.columns
			  WHERE table_schema='nexus' AND table_name='envelope_credentials'`,
		);
		assert.ok(
			!columns.rows.some(({ column_name }) =>
				/secret|material|password/i.test(column_name),
			),
		);
		const after = await pool.query(
			`SELECT (SELECT count(*) FROM public.tenants) AS tenants,
			        (SELECT count(*) FROM public.channel_accounts) AS accounts,
			        (SELECT count(*) FROM public.leads) AS leads`,
		);
		assert.deepEqual(after.rows, before.rows);
	});
});
