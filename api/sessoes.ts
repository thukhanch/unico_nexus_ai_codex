import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Pool, PoolClient } from "pg";

const COOKIE_NAME = "nexus_sessao";
const SESSION_SECONDS = 8 * 60 * 60;
const SCRYPT_N = 16_384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_BYTES = 64;
const SCRYPT_MAXMEM = 64 * 1024 * 1024;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_FAILURES = 5;
const RATE_BUCKET_LIMIT = 10_000;
const environments = new Set(["local", "integracao", "staging", "producao"]);

type LoginBody = { login: string; password: string };

export type SessionPrincipal = {
	operatorId: string;
	tenantId: string;
	login: string;
	sessionId: string;
	expiresAt: Date;
};

export type AuthorizationResult<T> =
	| { authorized: false }
	| { authorized: true; principal: SessionPrincipal; value: T };

type RateBucket = { failures: number; inFlight: number; expiresAt: number };
type FinishRateAttempt = (success?: boolean) => void;

function deriveKey(password: string, salt: Buffer): Promise<Buffer> {
	return new Promise((resolve, reject) => {
		scrypt(
			password,
			salt,
			SCRYPT_BYTES,
			{ N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, maxmem: SCRYPT_MAXMEM },
			(error, key) => (error ? reject(error) : resolve(key as Buffer)),
		);
	});
}

export async function hashOperatorPassword(password: string): Promise<string> {
	if (
		typeof password !== "string" ||
		password.length < 12 ||
		password.length > 1024
	) {
		throw new Error("A senha deve ter entre 12 e 1024 caracteres.");
	}
	const salt = randomBytes(16);
	const key = await deriveKey(password, salt);
	return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString("hex")}$${key.toString("hex")}`;
}

export function normalizeOperatorLogin(login: string): string | null {
	const normalized = login.normalize("NFKC").trim().toLowerCase();
	return /^[a-z0-9][a-z0-9._@+-]{0,159}$/.test(normalized) ? normalized : null;
}

async function verifyOperatorPassword(
	password: string,
	encoded: string,
): Promise<boolean> {
	const match =
		/^scrypt\$(\d+)\$(\d+)\$(\d+)\$([a-f0-9]{32})\$([a-f0-9]{128})$/.exec(
			encoded,
		);
	if (
		!match ||
		Number(match[1]) !== SCRYPT_N ||
		Number(match[2]) !== SCRYPT_R ||
		Number(match[3]) !== SCRYPT_P
	) {
		await deriveKey(password, Buffer.alloc(16, 0x5a));
		return false;
	}
	const actual = await deriveKey(password, Buffer.from(match[4], "hex"));
	const expected = Buffer.from(match[5], "hex");
	return timingSafeEqual(actual, expected);
}

function sessionHash(token: string): Buffer | null {
	if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
	return createHash("sha256").update(token, "ascii").digest();
}

function readCookie(request: FastifyRequest): string | null {
	const header = request.headers.cookie;
	if (typeof header !== "string") return null;
	const values = header
		.split(";")
		.map((part) => part.trim())
		.filter((part) => part.startsWith(`${COOKIE_NAME}=`));
	if (values.length !== 1) return null;
	return values[0].slice(COOKIE_NAME.length + 1);
}

function cookieValue(token: string | null, ambiente: string): string {
	const attributes = [
		`${COOKIE_NAME}=${token ?? ""}`,
		"Path=/",
		"HttpOnly",
		"SameSite=Strict",
		`Max-Age=${token ? SESSION_SECONDS : 0}`,
	];
	if (ambiente !== "local" && ambiente !== "integracao")
		attributes.push("Secure");
	if (!token) attributes.push("Expires=Thu, 01 Jan 1970 00:00:00 GMT");
	return attributes.join("; ");
}

function originIsSame(request: FastifyRequest, ambiente: string): boolean {
	const originHeader = request.headers.origin;
	const host = request.headers.host;
	if (typeof originHeader !== "string" || typeof host !== "string")
		return false;
	try {
		const origin = new URL(originHeader);
		const requestOrigin = new URL(`${origin.protocol}//${host}`);
		const local = ambiente === "local" || ambiente === "integracao";
		const fetchSite = request.headers["sec-fetch-site"];
		return (
			(origin.protocol === "https:" ||
				(local && origin.protocol === "http:")) &&
			origin.origin === requestOrigin.origin &&
			origin.pathname === "/" &&
			!origin.search &&
			!origin.hash &&
			!origin.username &&
			!origin.password &&
			(fetchSite === undefined || fetchSite === "same-origin")
		);
	} catch {
		return false;
	}
}

function rateKeys(request: FastifyRequest, normalizedLogin: string): string[] {
	const address = request.ip || "unknown";
	return [address, `${address}\0${normalizedLogin}`].map((value) =>
		createHash("sha256").update(value).digest("hex"),
	);
}

export function createLoginAttemptLimiter(bucketLimit = RATE_BUCKET_LIMIT) {
	const buckets = new Map<string, RateBucket>();
	return {
		reserve(keys: string[], now: number): FinishRateAttempt | null {
			for (const [key, bucket] of buckets) {
				if (bucket.expiresAt <= now && bucket.inFlight === 0)
					buckets.delete(key);
			}
			const missing = keys.filter((key) => !buckets.has(key)).length;
			if (buckets.size + missing > bucketLimit) return null;
			const reserved = keys.map((key) => {
				let bucket = buckets.get(key);
				if (!bucket) {
					bucket = {
						failures: 0,
						inFlight: 0,
						expiresAt: now + RATE_WINDOW_MS,
					};
					buckets.set(key, bucket);
				} else if (bucket.expiresAt <= now) {
					bucket.failures = 0;
					bucket.expiresAt = now + RATE_WINDOW_MS;
				}
				return bucket;
			});
			if (
				reserved.some(
					(bucket) => bucket.failures + bucket.inFlight >= RATE_MAX_FAILURES,
				)
			) {
				for (const [index, key] of keys.entries()) {
					if (reserved[index].inFlight === 0 && reserved[index].failures === 0)
						buckets.delete(key);
				}
				return null;
			}
			for (const bucket of reserved) bucket.inFlight += 1;
			let completed = false;
			return (success = false) => {
				if (completed) return;
				completed = true;
				for (const bucket of reserved) {
					bucket.inFlight = Math.max(0, bucket.inFlight - 1);
					if (success) bucket.failures = 0;
					else bucket.failures += 1;
				}
			};
		},
	};
}

const loginAttemptLimiter = createLoginAttemptLimiter();

function validLoginBody(body: unknown): LoginBody | null {
	if (typeof body !== "object" || body === null || Array.isArray(body))
		return null;
	const record = body as Record<string, unknown>;
	if (
		Object.keys(record).some((key) => key !== "login" && key !== "password") ||
		typeof record.login !== "string" ||
		typeof record.password !== "string" ||
		record.login.length > 512 ||
		record.password.length < 1 ||
		record.password.length > 1024
	) {
		return null;
	}
	return { login: record.login, password: record.password };
}

/**
 * Holds row locks for the session, operator, membership, and tenant through
 * the caller's database effect. Revocation therefore serializes with that effect.
 * Callers use principal.tenantId; request-supplied tenant IDs are never inputs.
 */
async function withSessionLookup<T>(
	pool: Pool,
	lookup: { tokenDigest?: Buffer; sessionId?: string },
	action: (client: PoolClient, principal: SessionPrincipal) => Promise<T>,
): Promise<AuthorizationResult<T>> {
	if (!lookup.tokenDigest && !lookup.sessionId) return { authorized: false };
	const client = await pool.connect();
	let transaction = false;
	try {
		await client.query("BEGIN");
		transaction = true;
		const sessionSelector = lookup.tokenDigest
			? "s.token_hash = $1"
			: "s.id = $1::uuid";
		const result = await client.query<{
			session_id: string;
			operator_id: string;
			tenant_id: string;
			login: string;
			expires_at: Date;
		}>(
			`SELECT s.id AS session_id, s.operator_id, s.tenant_id, o.login, s.expires_at
			 FROM public.operator_sessions AS s
			 JOIN public.operators AS o ON o.id = s.operator_id AND o.status = 'active'
			 JOIN public.operator_tenants AS ot
			   ON (ot.operator_id, ot.tenant_id) = (s.operator_id, s.tenant_id)
			  AND ot.status = 'active'
			 JOIN public.tenants AS t ON t.id = s.tenant_id AND t.status = 'active'
			 WHERE ${sessionSelector} AND s.revoked_at IS NULL AND s.expires_at > clock_timestamp()
			 FOR UPDATE OF s, o, ot, t`,
			[lookup.tokenDigest ?? lookup.sessionId],
		);
		if (result.rowCount !== 1) {
			await client.query("ROLLBACK");
			transaction = false;
			return { authorized: false };
		}
		const row = result.rows[0];
		const stillValid = await client.query<{ valid: boolean }>(
			"SELECT expires_at > clock_timestamp() AS valid FROM public.operator_sessions WHERE id = $1",
			[row.session_id],
		);
		if (!stillValid.rows[0].valid) {
			await client.query("ROLLBACK");
			transaction = false;
			return { authorized: false };
		}
		const principal: SessionPrincipal = {
			operatorId: row.operator_id,
			tenantId: row.tenant_id,
			login: row.login,
			sessionId: row.session_id,
			expiresAt: row.expires_at,
		};
		await client.query("SELECT set_config('app.operator_id', $1, true)", [
			principal.operatorId,
		]);
		await client.query("SELECT set_config('app.tenant_id', $1, true)", [
			principal.tenantId,
		]);
		const value = await action(client, principal);
		await client.query("COMMIT");
		transaction = false;
		return { authorized: true, principal, value };
	} catch (error) {
		if (transaction) await client.query("ROLLBACK");
		throw error;
	} finally {
		client.release();
	}
}

export function withAuthorizedSession<T>(
	pool: Pool,
	token: string | null,
	action: (client: PoolClient, principal: SessionPrincipal) => Promise<T>,
): Promise<AuthorizationResult<T>> {
	const tokenDigest = token ? sessionHash(token) : null;
	return withSessionLookup(
		pool,
		{ tokenDigest: tokenDigest ?? undefined },
		action,
	);
}

/** Queue only this opaque database reference; never persist the browser cookie. */
export function withAuthorizedSessionReference<T>(
	pool: Pool,
	sessionId: string,
	action: (client: PoolClient, principal: SessionPrincipal) => Promise<T>,
): Promise<AuthorizationResult<T>> {
	if (
		!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
			sessionId,
		)
	)
		return Promise.resolve({ authorized: false });
	return withSessionLookup(pool, { sessionId }, action);
}

export function registrarSessoes(
	app: FastifyInstance,
	pool: Pool,
	ambiente: string,
): void {
	if (!environments.has(ambiente))
		throw new Error("Ambiente de sessão inválido.");
	const noStore = async (_request: FastifyRequest, reply: FastifyReply) => {
		reply.header("cache-control", "private, no-store");
	};

	app.post(
		"/api/sessoes/login",
		{ bodyLimit: 4096, onRequest: noStore },
		async (request, reply) => {
			if (!originIsSame(request, ambiente))
				return reply.code(403).send({ erro: "Origem não permitida." });
			const body = validLoginBody(request.body);
			const login = body && normalizeOperatorLogin(body.login);
			if (!body || !login)
				return reply.code(400).send({ erro: "Credenciais inválidas." });

			const keys = rateKeys(request, login);
			const now = Date.now();
			const finishAttempt = loginAttemptLimiter.reserve(keys, now);
			if (!finishAttempt) {
				reply.header("retry-after", String(Math.ceil(RATE_WINDOW_MS / 1000)));
				return reply
					.code(429)
					.send({ erro: "Muitas tentativas. Tente novamente mais tarde." });
			}
			let authenticated = false;
			try {
				const candidates = await pool.query<{
					id: string;
					login: string;
					password_hash: string;
					tenant_id: string;
				}>(
					`SELECT o.id, o.login, o.password_hash, ot.tenant_id
					 FROM public.operators AS o
					 JOIN public.operator_tenants AS ot ON ot.operator_id = o.id AND ot.status = 'active'
					 JOIN public.tenants AS t ON t.id = ot.tenant_id AND t.status = 'active'
					 WHERE o.login = $1 AND o.status = 'active'
					 ORDER BY ot.tenant_id
					 LIMIT 2`,
					[login],
				);
				const candidate = candidates.rows[0];
				let passwordMatches = false;
				if (candidate)
					passwordMatches = await verifyOperatorPassword(
						body.password,
						candidate.password_hash,
					);
				else await deriveKey(body.password, Buffer.alloc(16, 0x5a));
				if (!passwordMatches || candidates.rowCount !== 1)
					return reply.code(401).send({ erro: "Credenciais inválidas." });

				const client = await pool.connect();
				const token = randomBytes(32).toString("base64url");
				const tokenDigest = sessionHash(token);
				let transaction = false;
				try {
					await client.query("BEGIN");
					transaction = true;
					const locked = await client.query<{
						id: string;
						login: string;
						password_hash: string;
						tenant_id: string;
					}>(
						`SELECT o.id, o.login, o.password_hash, ot.tenant_id
						 FROM public.operators AS o
						 JOIN public.operator_tenants AS ot
						   ON ot.operator_id = o.id AND ot.status = 'active'
						 JOIN public.tenants AS t ON t.id = ot.tenant_id AND t.status = 'active'
						 WHERE o.id = $1 AND o.login = $2 AND o.status = 'active'
						 FOR UPDATE OF o, ot, t`,
						[candidate.id, login],
					);
					if (
						locked.rowCount !== 1 ||
						locked.rows[0].password_hash !== candidate.password_hash ||
						locked.rows[0].tenant_id !== candidate.tenant_id
					) {
						await client.query("ROLLBACK");
						transaction = false;
						return reply.code(401).send({ erro: "Credenciais inválidas." });
					}
					const inserted = await client.query<{ expires_at: Date }>(
						`INSERT INTO public.operator_sessions
						 (token_hash, operator_id, tenant_id, expires_at)
						 VALUES ($1, $2, $3, clock_timestamp() + make_interval(secs => $4))
						 RETURNING expires_at`,
						[tokenDigest, candidate.id, candidate.tenant_id, SESSION_SECONDS],
					);
					await client.query("COMMIT");
					transaction = false;
					authenticated = true;
					reply.header("set-cookie", cookieValue(token, ambiente));
					return reply.code(200).send({
						operador: { id: candidate.id, login: candidate.login },
						tenantId: candidate.tenant_id,
						expiresAt: inserted.rows[0].expires_at,
					});
				} catch (error) {
					if (transaction) await client.query("ROLLBACK").catch(() => {});
					throw error;
				} finally {
					client.release();
				}
			} catch {
				return reply
					.code(503)
					.send({ erro: "Serviço de autenticação indisponível." });
			} finally {
				finishAttempt(authenticated);
			}
		},
	);

	app.get("/api/sessoes", { onRequest: noStore }, async (request, reply) => {
		try {
			const result = await withAuthorizedSession(
				pool,
				readCookie(request),
				async (_client, principal) => ({
					operador: { id: principal.operatorId, login: principal.login },
					tenantId: principal.tenantId,
					expiresAt: principal.expiresAt,
				}),
			);
			if (!result.authorized) {
				reply.header("set-cookie", cookieValue(null, ambiente));
				return reply.code(401).send({ erro: "Sessão inválida ou expirada." });
			}
			return reply.code(200).send(result.value);
		} catch {
			return reply
				.code(503)
				.send({ erro: "Serviço de autenticação indisponível." });
		}
	});

	app.post(
		"/api/sessoes/logout",
		{ onRequest: noStore },
		async (request, reply) => {
			if (!originIsSame(request, ambiente))
				return reply.code(403).send({ erro: "Origem não permitida." });
			try {
				const token = readCookie(request);
				const tokenDigest = token ? sessionHash(token) : null;
				if (tokenDigest) {
					await pool.query(
						`UPDATE public.operator_sessions SET revoked_at = clock_timestamp()
					 WHERE token_hash = $1 AND revoked_at IS NULL`,
						[tokenDigest],
					);
				}
				reply.header("set-cookie", cookieValue(null, ambiente));
				return reply.code(204).send();
			} catch {
				return reply
					.code(503)
					.send({ erro: "Serviço de autenticação indisponível." });
			}
		},
	);
}
