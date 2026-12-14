import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import Fastify from "fastify";
import pg from "pg";
import {
	createLoginAttemptLimiter,
	hashOperatorPassword,
	registrarSessoes,
	withAuthorizedSession,
	withAuthorizedSessionReference,
} from "../../dist/api/sessoes.js";

const hasDatabase = ["PGHOST", "PGDATABASE", "PGUSER", "PGPASSWORD"].every(
	(name) => Boolean(process.env[name]),
);

function cookieFrom(response) {
	const value = response.headers["set-cookie"];
	assert.equal(typeof value, "string");
	return value.split(";", 1)[0];
}

function tokenFrom(cookie) {
	return cookie.slice("nexus_sessao=".length);
}

test("limite de tentativas conta reservas concorrentes e falha fechado ao saturar", () => {
	const limiter = createLoginAttemptLimiter(2);
	const finish = limiter.reserve(["ip-a", "login-a"], 1);
	assert.equal(typeof finish, "function");
	const secondInFlight = limiter.reserve(["ip-a", "login-a"], 2);
	const thirdInFlight = limiter.reserve(["ip-a", "login-a"], 3);
	const fourthInFlight = limiter.reserve(["ip-a", "login-a"], 4);
	const fifthInFlight = limiter.reserve(["ip-a", "login-a"], 5);
	assert.equal(typeof secondInFlight, "function");
	assert.equal(typeof thirdInFlight, "function");
	assert.equal(typeof fourthInFlight, "function");
	assert.equal(typeof fifthInFlight, "function");
	assert.equal(limiter.reserve(["ip-a", "login-a"], 6), null);
	for (const complete of [
		finish,
		secondInFlight,
		thirdInFlight,
		fourthInFlight,
		fifthInFlight,
	])
		complete(false);
	assert.equal(limiter.reserve(["ip-a", "login-a"], 7), null);
	assert.equal(limiter.reserve(["ip-b", "login-b"], 8), null);
});

async function createTenant(pool, suffix) {
	const id = randomUUID();
	await pool.query(
		`INSERT INTO public.tenants (id, name, display_name, kind, timezone)
		 VALUES ($1, $2, $2, 'pilot', 'UTC')`,
		[id, `G3 session ${suffix}`],
	);
	return id;
}

async function createOperator(pool, login, tenantId, passwordHash) {
	const result = await pool.query(
		`INSERT INTO public.operators (login, password_hash) VALUES ($1, $2) RETURNING id`,
		[login, passwordHash],
	);
	const operatorId = result.rows[0].id;
	await pool.query(
		"INSERT INTO public.operator_tenants (operator_id, tenant_id) VALUES ($1, $2)",
		[operatorId, tenantId],
	);
	return operatorId;
}

async function login(
	app,
	loginName,
	password,
	remoteAddress = "192.0.2.10",
	origin = "http://localhost",
) {
	return app.inject({
		method: "POST",
		url: "/api/sessoes/login",
		remoteAddress,
		headers: { origin, host: "localhost", "content-type": "application/json" },
		payload: { login: loginName, password },
	});
}

async function waitForLock(pool, queryFragment, timeoutMs = 5000) {
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) {
		const result = await pool.query(
			`SELECT 1 FROM pg_stat_activity
			 WHERE wait_event_type = 'Lock' AND query LIKE $1 LIMIT 1`,
			[`%${queryFragment}%`],
		);
		if (result.rowCount) return;
		await delay(25);
	}
	throw new Error("A operação de teste não aguardou o lock esperado.");
}

test("sessões G3: vínculo, CSRF, revogação serializada, expiração, reativação e limite concorrente", {
	skip: !hasDatabase,
}, async (t) => {
	const pool = new pg.Pool({ connectionTimeoutMillis: 5000 });
	const app = Fastify({ logger: false });
	registrarSessoes(app, pool, "local");
	await app.ready();
	const target = await pool.query(
		"SELECT current_database() AS database, current_user AS role, current_setting('server_version_num')::int AS version",
	);
	assert.equal(target.rows[0].database, "nexus");
	assert.equal(target.rows[0].role, "nexus_api");
	assert.ok(
		target.rows[0].version >= 160000 && target.rows[0].version < 170000,
	);
	const password = "senha de teste G3 longa";
	const passwordHash = await hashOperatorPassword(password);
	assert.ok(!passwordHash.includes(password));
	const tenantA = await createTenant(pool, randomUUID());
	const tenantB = await createTenant(pool, randomUUID());
	const operator = await createOperator(
		pool,
		`pilot-${randomUUID()}@example.invalid`,
		tenantA,
		passwordHash,
	);
	const loginName = (
		await pool.query("SELECT login FROM public.operators WHERE id = $1", [
			operator,
		])
	).rows[0].login;
	const createdTenants = [tenantA, tenantB];
	const createdOperators = [operator];
	const createdSessions = [];
	const correlationIds = [];

	try {
		await t.test(
			"login resolve tenant pelo vínculo, protege cookie e rejeita CSRF/forja",
			async () => {
				await assert.rejects(
					pool.query(
						"INSERT INTO public.operator_tenants (operator_id, tenant_id) VALUES ($1, $2)",
						[operator, tenantB],
					),
					(error) => error.code === "23505",
				);
				const forged = await app.inject({
					method: "POST",
					url: "/api/sessoes/login",
					headers: { origin: "http://localhost" },
					payload: { login: loginName, password, tenant_id: tenantB },
				});
				assert.equal(forged.statusCode, 400);
				assert.equal(forged.headers["set-cookie"], undefined);
				assert.match(forged.headers["cache-control"], /no-store/);

				const csrf = await login(
					app,
					loginName,
					password,
					"192.0.2.11",
					"http://attacker.invalid",
				);
				assert.equal(csrf.statusCode, 403);
				const response = await login(app, loginName, password);
				assert.equal(response.statusCode, 200, response.body);
				assert.equal(response.json().tenantId, tenantA);
				const cookie = cookieFrom(response);
				createdSessions.push({ cookie, token: tokenFrom(cookie) });
				assert.match(response.headers["set-cookie"], /HttpOnly/);
				assert.match(response.headers["set-cookie"], /SameSite=Strict/);
				assert.doesNotMatch(response.headers["set-cookie"], /Secure/);

				const privateResponse = await app.inject({
					url: `/api/sessoes?tenant_id=${tenantB}`,
					headers: { cookie },
				});
				assert.equal(privateResponse.statusCode, 200);
				assert.equal(privateResponse.json().tenantId, tenantA);
				assert.match(privateResponse.headers["cache-control"], /no-store/);

				const secureApp = Fastify({ logger: false });
				registrarSessoes(secureApp, pool, "producao");
				const secureLogin = await login(
					secureApp,
					loginName,
					password,
					"192.0.2.12",
					"https://localhost",
				);
				assert.equal(secureLogin.statusCode, 200, secureLogin.body);
				assert.match(secureLogin.headers["set-cookie"], /Secure/);
				const secureCookie = cookieFrom(secureLogin);
				createdSessions.push({
					cookie: secureCookie,
					token: tokenFrom(secureCookie),
				});
				await secureApp.close();
			},
		);

		await t.test(
			"efeito pendente serializa com logout; referência interna não revive",
			async () => {
				const { token } = createdSessions[0];
				let entered;
				const enteredAction = new Promise((resolve) => {
					entered = resolve;
				});
				let release;
				const gate = new Promise((resolve) => {
					release = resolve;
				});
				const correlationId = randomUUID();
				correlationIds.push(correlationId);
				const effect = withAuthorizedSession(
					pool,
					token,
					async (client, principal) => {
						entered(principal.sessionId);
						await gate;
						await client.query(
							`INSERT INTO public.audit_events
						 (tenant_id, event_type, entity_type, entity_id, component, actor_id, result_code, correlation_id)
						 VALUES ($1, 'g3_session_probe', 'test_effect', $2, 'checks/g3', $3, 'authorized', $4)`,
							[
								principal.tenantId,
								randomUUID(),
								principal.operatorId,
								correlationId,
							],
						);
						return principal.tenantId;
					},
				);
				const sessionId = await enteredAction;
				assert.notEqual(sessionId, token);
				const storedToken = await pool.query(
					"SELECT token_hash FROM public.operator_sessions WHERE id = $1",
					[sessionId],
				);
				assert.deepEqual(
					storedToken.rows[0].token_hash,
					createHash("sha256").update(token, "ascii").digest(),
				);
				const logout = app.inject({
					method: "POST",
					url: "/api/sessoes/logout",
					headers: {
						cookie: createdSessions[0].cookie,
						origin: "http://localhost",
					},
				});
				await waitForLock(
					pool,
					"UPDATE public.operator_sessions SET revoked_at",
				);
				release();
				const [effectResult, logoutResponse] = await Promise.all([
					effect,
					logout,
				]);
				assert.equal(effectResult.authorized, true);
				assert.equal(effectResult.value, tenantA);
				assert.equal(logoutResponse.statusCode, 204);
				assert.match(logoutResponse.headers["set-cookie"], /Max-Age=0/);

				let attemptedEffect = false;
				const denied = await withAuthorizedSessionReference(
					pool,
					sessionId,
					async () => {
						attemptedEffect = true;
						return pool.query("SELECT 1");
					},
				);
				assert.deepEqual(denied, { authorized: false });
				assert.equal(attemptedEffect, false);
				const count = await pool.query(
					"SELECT count(*)::int AS count FROM public.audit_events WHERE correlation_id = $1",
					[correlationId],
				);
				assert.equal(count.rows[0].count, 1);
			},
		);

		await t.test(
			"desativar e reativar vínculo revoga sessões antigas",
			async () => {
				const secondLogin = await login(app, loginName, password, "192.0.2.13");
				assert.equal(secondLogin.statusCode, 200, secondLogin.body);
				const cookie = cookieFrom(secondLogin);
				createdSessions.push({ cookie, token: tokenFrom(cookie) });
				await pool.query(
					"UPDATE public.operator_tenants SET status = 'inactive' WHERE operator_id = $1 AND tenant_id = $2",
					[operator, tenantA],
				);
				await pool.query(
					"UPDATE public.operator_tenants SET status = 'active' WHERE operator_id = $1 AND tenant_id = $2",
					[operator, tenantA],
				);
				const response = await app.inject({
					url: "/api/sessoes",
					headers: { cookie },
				});
				assert.equal(response.statusCode, 401);
			},
		);

		await t.test(
			"expiração revalidada depois da espera pelo lock",
			async () => {
				const fresh = await login(app, loginName, password, "192.0.2.14");
				assert.equal(fresh.statusCode, 200, fresh.body);
				const cookie = cookieFrom(fresh);
				createdSessions.push({ cookie, token: tokenFrom(cookie) });
				const tokenDigest = createHash("sha256")
					.update(tokenFrom(cookie), "ascii")
					.digest();
				const session = await pool.query(
					"SELECT id FROM public.operator_sessions WHERE token_hash = $1",
					[tokenDigest],
				);
				const sessionId = session.rows[0].id;
				await pool.query(
					"UPDATE public.operator_sessions SET expires_at = clock_timestamp() + interval '1500 milliseconds' WHERE id = $1",
					[sessionId],
				);
				const blocker = await pool.connect();
				await blocker.query("BEGIN");
				await blocker.query(
					"SELECT id FROM public.tenants WHERE id = $1 FOR UPDATE",
					[tenantA],
				);
				let attemptedEffect = false;
				const pending = withAuthorizedSessionReference(
					pool,
					sessionId,
					async () => {
						attemptedEffect = true;
					},
				);
				try {
					await waitForLock(pool, "FROM public.operator_sessions AS s");
					await delay(1800);
				} finally {
					await blocker.query("ROLLBACK");
					blocker.release();
				}
				assert.deepEqual(await pending, { authorized: false });
				assert.equal(attemptedEffect, false);
			},
		);

		await t.test("tentativas em andamento já consomem o limite", async () => {
			const requests = Array.from({ length: 8 }, () =>
				login(
					app,
					`unknown-${randomUUID()}@example.invalid`,
					"senha incorreta longa",
					"192.0.2.99",
				),
			);
			const responses = await Promise.all(requests);
			assert.equal(
				responses.filter((response) => response.statusCode === 429).length,
				3,
			);
			assert.equal(
				responses.filter((response) => response.statusCode === 401).length,
				5,
			);
		});

		await t.test("desativar e reativar operador revoga sessão", async () => {
			const fresh = await login(app, loginName, password, "192.0.2.15");
			assert.equal(fresh.statusCode, 200, fresh.body);
			const cookie = cookieFrom(fresh);
			createdSessions.push({ cookie, token: tokenFrom(cookie) });
			await pool.query(
				"UPDATE public.operators SET status = 'inactive' WHERE id = $1",
				[operator],
			);
			await pool.query(
				"UPDATE public.operators SET status = 'active' WHERE id = $1",
				[operator],
			);
			assert.equal(
				(await app.inject({ url: "/api/sessoes", headers: { cookie } }))
					.statusCode,
				401,
			);
		});

		await t.test("desativar e reativar empresa revoga sessão", async () => {
			const fresh = await login(app, loginName, password, "192.0.2.16");
			assert.equal(fresh.statusCode, 200, fresh.body);
			const cookie = cookieFrom(fresh);
			createdSessions.push({ cookie, token: tokenFrom(cookie) });
			await pool.query(
				"UPDATE public.tenants SET status = 'inactive' WHERE id = $1",
				[tenantA],
			);
			await pool.query(
				"UPDATE public.tenants SET status = 'active' WHERE id = $1",
				[tenantA],
			);
			assert.equal(
				(await app.inject({ url: "/api/sessoes", headers: { cookie } }))
					.statusCode,
				401,
			);
		});

		await t.test(
			"ambiente inacessível retorna erro genérico e no-store",
			async () => {
				const failingApp = Fastify({ logger: false });
				registrarSessoes(
					failingApp,
					{
						query: async () => {
							throw new Error("internal sentinel");
						},
					},
					"local",
				);
				const response = await login(
					failingApp,
					loginName,
					password,
					"192.0.2.17",
				);
				assert.equal(response.statusCode, 503);
				assert.doesNotMatch(response.body, /internal sentinel|senha de teste/);
				assert.match(response.headers["cache-control"], /no-store/);
				await failingApp.close();
			},
		);

		await t.test(
			"falha após BEGIN faz rollback e mantém resposta genérica",
			async () => {
				const stored = await pool.query(
					"SELECT password_hash FROM public.operators WHERE id = $1",
					[operator],
				);
				const statements = [];
				let released = false;
				const mockPool = {
					query: async () => ({
						rowCount: 1,
						rows: [
							{
								id: operator,
								login: loginName,
								password_hash: stored.rows[0].password_hash,
								tenant_id: tenantA,
							},
						],
					}),
					connect: async () => ({
						query: async (sql) => {
							statements.push(sql);
							if (sql.includes("FOR UPDATE OF o, ot, t"))
								throw new Error("internal sentinel");
							return { rowCount: 0, rows: [] };
						},
						release: () => {
							released = true;
						},
					}),
				};
				const failingApp = Fastify({ logger: false });
				registrarSessoes(failingApp, mockPool, "local");
				const response = await login(
					failingApp,
					loginName,
					password,
					"192.0.2.18",
				);
				assert.equal(response.statusCode, 503);
				assert.doesNotMatch(response.body, /internal sentinel|senha de teste/);
				assert.ok(statements.includes("BEGIN"));
				assert.ok(statements.includes("ROLLBACK"));
				assert.equal(released, true);
				await failingApp.close();
			},
		);
	} finally {
		if (correlationIds.length)
			await pool.query(
				"DELETE FROM public.audit_events WHERE correlation_id = ANY($1::uuid[])",
				[correlationIds],
			);
		if (createdSessions.length) {
			const digests = createdSessions.map((session) =>
				createHash("sha256").update(session.token, "ascii").digest(),
			);
			await pool.query(
				"DELETE FROM public.operator_sessions WHERE token_hash = ANY($1::bytea[])",
				[digests],
			);
		}
		if (createdOperators.length) {
			await pool.query(
				"DELETE FROM public.operator_tenants WHERE operator_id = ANY($1::uuid[])",
				[createdOperators],
			);
			await pool.query(
				"DELETE FROM public.operators WHERE id = ANY($1::uuid[])",
				[createdOperators],
			);
		}
		await pool.query("DELETE FROM public.tenants WHERE id = ANY($1::uuid[])", [
			createdTenants,
		]);
		await app.close();
		await pool.end();
	}
});
