import { createHash, randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Pool, PoolClient } from "pg";
import {
	type SessionPrincipal,
	withAuthorizedSession,
	withAuthorizedSessionReference,
} from "./sessoes.js";

type Role = "owner" | "admin" | "operator" | "viewer";
type Action = "read" | "handoff:assume" | "handoff:return" | "export:leads";
type RouteResult = { status: number; body: Record<string, unknown> };
type ExportRow = {
	id: string;
	name: string | null;
	phone: string;
	status: string;
	lastInteractionAt: Date;
};

const permissions: Record<Action, readonly Role[]> = {
	read: ["owner", "admin", "operator", "viewer"],
	"handoff:assume": ["owner", "admin", "operator"],
	"handoff:return": ["owner", "admin", "operator"],
	"export:leads": ["owner", "admin"],
};
const uuidPattern =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const idempotencyPattern = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

function cookieToken(request: FastifyRequest): string | null {
	const header = request.headers.cookie;
	if (typeof header !== "string") return null;
	const values = header
		.split(";")
		.map((part) => part.trim())
		.filter((part) => part.startsWith("nexus_sessao="));
	return values.length === 1 ? values[0].slice("nexus_sessao=".length) : null;
}

function sameOrigin(request: FastifyRequest, ambiente: string): boolean {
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

function correlationId(request: FastifyRequest): string | null {
	const value = request.headers["x-correlation-id"];
	if (value === undefined) return randomUUID();
	return typeof value === "string" && uuidPattern.test(value) ? value : null;
}

function validIdempotencyKey(request: FastifyRequest): string | null {
	const value = request.headers["idempotency-key"];
	return typeof value === "string" && idempotencyPattern.test(value)
		? value
		: null;
}

async function roleFor(
	client: PoolClient,
	principal: SessionPrincipal,
): Promise<Role | null> {
	const result = await client.query<{ role: Role }>(
		`SELECT role FROM public.operator_tenants
		 WHERE operator_id = $1 AND tenant_id = $2 AND status = 'active'`,
		[principal.operatorId, principal.tenantId],
	);
	return result.rows[0]?.role ?? null;
}

async function authorize(
	client: PoolClient,
	principal: SessionPrincipal,
	action: Action,
): Promise<boolean> {
	const role = await roleFor(client, principal);
	return role !== null && permissions[action].includes(role);
}

function attachNoStore(reply: FastifyReply): void {
	reply.header("cache-control", "private, no-store");
}

function attachCorrelation(reply: FastifyReply, id: string): void {
	reply.header("x-correlation-id", id);
}

async function runCommand(
	client: PoolClient,
	principal: SessionPrincipal,
	key: string,
	correlation: string,
	requestHash: Buffer,
	operation: () => Promise<RouteResult>,
): Promise<RouteResult> {
	const lockKey = `${principal.tenantId}:${principal.operatorId}:${key}`;
	await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [
		lockKey,
	]);
	const saved = await client.query<{
		request_hash: Buffer;
		response_status: number;
		response_body: Record<string, unknown>;
	}>(
		`SELECT request_hash, response_status, response_body
		 FROM public.api_command_receipts
		 WHERE tenant_id = $1 AND actor_kind = 'operator' AND actor_ref = $2
		   AND idempotency_key = $3`,
		[principal.tenantId, principal.operatorId, key],
	);
	if (saved.rowCount) {
		if (!saved.rows[0].request_hash.equals(requestHash))
			return { status: 409, body: { erro: "Chave idempotente reutilizada." } };
		return {
			status: saved.rows[0].response_status,
			body: saved.rows[0].response_body,
		};
	}
	const response = await operation();
	await client.query(
		`INSERT INTO public.api_command_receipts
		 (tenant_id, actor_kind, actor_ref, idempotency_key, request_hash,
		  response_status, response_body, correlation_id)
		 VALUES ($1, 'operator', $2, $3, $4, $5, $6::jsonb, $7)`,
		[
			principal.tenantId,
			principal.operatorId,
			key,
			requestHash,
			response.status,
			JSON.stringify(response.body),
			correlation,
		],
	);
	return response;
}

function requestHash(action: string, resourceId: string): Buffer {
	return createHash("sha256")
		.update(JSON.stringify({ action, resourceId }), "utf8")
		.digest();
}

async function audit(
	client: PoolClient,
	principal: SessionPrincipal,
	correlation: string,
	eventType: string,
	entityId: string,
): Promise<void> {
	await client.query(
		`INSERT INTO public.audit_events
		 (tenant_id, event_type, entity_type, entity_id, component, actor_id,
		  actor_kind, actor_ref, result_code, correlation_id)
		 VALUES ($1, $2, 'handoff', $3, 'api.painel', $4, 'operator', $4, 'success', $5)`,
		[
			principal.tenantId,
			eventType,
			entityId,
			principal.operatorId,
			correlation,
		],
	);
}

/** Rechecks the opaque session reference inside the transaction that reads and releases export data. */
export function deliverPendingLeadExport<T>(
	pool: Pool,
	sessionId: string,
	deliver: (client: PoolClient, principal: SessionPrincipal) => Promise<T>,
) {
	return withAuthorizedSessionReference(pool, sessionId, deliver);
}

export function registrarRotasPainel(
	app: FastifyInstance,
	pool: Pool,
	ambiente: string,
): void {
	app.addHook("onRequest", async (request, reply) => {
		if (!request.url.startsWith("/api/painel/")) return;
		attachNoStore(reply);
		if (request.method !== "GET" && !sameOrigin(request, ambiente))
			return reply.code(403).send({ erro: "Origem não permitida." });
	});

	app.get("/api/painel/leads", async (request, reply) => {
		const correlation = correlationId(request);
		if (!correlation)
			return reply.code(400).send({ erro: "Correlação inválida." });
		attachCorrelation(reply, correlation);
		try {
			const result = await withAuthorizedSession(
				pool,
				cookieToken(request),
				async (client, principal) => {
					if (!(await authorize(client, principal, "read"))) return null;
					const rows = await client.query(
						`SELECT id, name, status, last_interaction_at AS "lastInteractionAt"
					 FROM public.leads WHERE tenant_id = $1
					 ORDER BY last_interaction_at DESC, id LIMIT 100`,
						[principal.tenantId],
					);
					return rows.rows;
				},
			);
			if (!result.authorized)
				return reply.code(401).send({ erro: "Sessão inválida ou expirada." });
			if (result.value === null)
				return reply.code(403).send({ erro: "Ação não autorizada." });
			return { leads: result.value };
		} catch {
			return reply.code(503).send({ erro: "Consulta indisponível." });
		}
	});

	app.get("/api/painel/handoffs", async (request, reply) => {
		const correlation = correlationId(request);
		if (!correlation)
			return reply.code(400).send({ erro: "Correlação inválida." });
		attachCorrelation(reply, correlation);
		try {
			const result = await withAuthorizedSession(
				pool,
				cookieToken(request),
				async (client, principal) => {
					if (!(await authorize(client, principal, "read"))) return null;
					const rows = await client.query(
						`SELECT h.id, h.status, h.reason_code AS "reasonCode", h.summary,
					        h.operator_id AS "operatorId", h.requested_at AS "requestedAt",
					        l.name AS "leadName"
					 FROM public.handoffs h
					 JOIN public.leads l ON (l.tenant_id, l.id) = (h.tenant_id, h.lead_id)
					 WHERE h.tenant_id = $1 AND h.status IN ('requested', 'assigned', 'in_service')
					 ORDER BY h.requested_at, h.id LIMIT 100`,
						[principal.tenantId],
					);
					return rows.rows;
				},
			);
			if (!result.authorized)
				return reply.code(401).send({ erro: "Sessão inválida ou expirada." });
			if (result.value === null)
				return reply.code(403).send({ erro: "Ação não autorizada." });
			return { handoffs: result.value };
		} catch {
			return reply.code(503).send({ erro: "Consulta indisponível." });
		}
	});

	app.get("/api/painel/exportacao/leads", async (request, reply) => {
		const correlation = correlationId(request);
		if (!correlation)
			return reply.code(400).send({ erro: "Correlação inválida." });
		attachCorrelation(reply, correlation);
		try {
			const authorized = await withAuthorizedSession(
				pool,
				cookieToken(request),
				async (_client, principal) => ({
					sessionId: principal.sessionId,
				}),
			);
			if (!authorized.authorized)
				return reply.code(401).send({ erro: "Sessão inválida ou expirada." });
			const delivered = await deliverPendingLeadExport(
				pool,
				authorized.value.sessionId,
				async (client, principal) => {
					if (!(await authorize(client, principal, "export:leads")))
						return null;
					const rows = await client.query<ExportRow>(
						`SELECT id, name, phone_normalized AS phone, status,
					        last_interaction_at AS "lastInteractionAt"
					 FROM public.leads WHERE tenant_id = $1 ORDER BY id LIMIT 1000`,
						[principal.tenantId],
					);
					await client.query(
						`INSERT INTO public.audit_events
				 (tenant_id, event_type, entity_type, entity_id, component, actor_id,
				  actor_kind, actor_ref, result_code, correlation_id)
				 VALUES ($1, 'lead.exported', 'tenant_export', $1, 'api.painel', $2,
				  'operator', $2, 'success', $3)`,
						[principal.tenantId, principal.operatorId, correlation],
					);
					return rows.rows;
				},
			);
			if (!delivered.authorized)
				return reply.code(401).send({ erro: "Sessão inválida ou expirada." });
			if (delivered.value === null)
				return reply.code(403).send({ erro: "Ação não autorizada." });
			return { leads: delivered.value };
		} catch {
			return reply.code(503).send({ erro: "Exportação indisponível." });
		}
	});

	const handoffCommand = async (
		request: FastifyRequest<{ Params: { id: string } }>,
		reply: FastifyReply,
		action: "assumir" | "devolver",
	): Promise<unknown> => {
		const { id } = request.params;
		const key = validIdempotencyKey(request);
		const correlation = correlationId(request);
		if (!uuidPattern.test(id) || !key || !correlation)
			return reply
				.code(400)
				.send({ erro: "Identificador, idempotência ou correlação inválidos." });
		attachCorrelation(reply, correlation);
		try {
			const result = await withAuthorizedSession(
				pool,
				cookieToken(request),
				async (client, principal) => {
					const permission: Action =
						action === "assumir" ? "handoff:assume" : "handoff:return";
					if (!(await authorize(client, principal, permission)))
						return { status: 403, body: { erro: "Ação não autorizada." } };
					return runCommand(
						client,
						principal,
						key,
						correlation,
						requestHash(action, id),
						async () => {
							if (action === "assumir") {
								const updated = await client.query(
									`UPDATE public.handoffs SET status = 'assigned', operator_id = $3,
								 assigned_at = clock_timestamp(), updated_at = clock_timestamp()
								 WHERE tenant_id = $1 AND id = $2 AND status = 'requested'
								 RETURNING id, status, operator_id AS "operatorId"`,
									[principal.tenantId, id, principal.operatorId],
								);
								if (!updated.rowCount)
									return {
										status: 404,
										body: { erro: "Atendimento indisponível." },
									};
								await audit(
									client,
									principal,
									correlation,
									"handoff.assigned",
									id,
								);
								return { status: 200, body: updated.rows[0] };
							}
							const current = await client.query<{
								operator_id: string | null;
							}>(
								`SELECT operator_id FROM public.handoffs
							 WHERE tenant_id = $1 AND id = $2
							   AND status IN ('assigned', 'in_service') FOR UPDATE`,
								[principal.tenantId, id],
							);
							if (!current.rowCount)
								return {
									status: 404,
									body: { erro: "Atendimento indisponível." },
								};
							const role = await roleFor(client, principal);
							if (
								role === "operator" &&
								current.rows[0].operator_id !== principal.operatorId
							)
								return { status: 403, body: { erro: "Ação não autorizada." } };
							await client.query(
								`UPDATE public.handoffs SET status = 'closed', closed_at = clock_timestamp(),
							 closed_by = $3, updated_at = clock_timestamp()
							 WHERE tenant_id = $1 AND id = $2`,
								[principal.tenantId, id, principal.operatorId],
							);
							const resumed = await client.query(
								`UPDATE public.conversations SET status = 'active', updated_at = clock_timestamp()
							 WHERE tenant_id = $1 AND id = (
							   SELECT conversation_id FROM public.handoffs WHERE tenant_id = $1 AND id = $2
							 ) AND status = 'human' RETURNING id`,
								[principal.tenantId, id],
							);
							if (!resumed.rowCount)
								return {
									status: 409,
									body: { erro: "Conversa não pode voltar à IA." },
								};
							await audit(
								client,
								principal,
								correlation,
								"handoff.returned_to_ai",
								id,
							);
							return {
								status: 200,
								body: { id, status: "closed", conversationMode: "ai" },
							};
						},
					);
				},
			);
			if (!result.authorized)
				return reply.code(401).send({ erro: "Sessão inválida ou expirada." });
			return reply.code(result.value.status).send(result.value.body);
		} catch {
			return reply.code(503).send({ erro: "Comando indisponível." });
		}
	};

	app.post<{ Params: { id: string } }>(
		"/api/painel/handoffs/:id/assumir",
		(request, reply) => handoffCommand(request, reply, "assumir"),
	);
	app.post<{ Params: { id: string } }>(
		"/api/painel/handoffs/:id/devolver",
		(request, reply) => handoffCommand(request, reply, "devolver"),
	);
}
