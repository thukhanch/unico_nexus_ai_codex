import { fileURLToPath } from "node:url";
import staticFiles from "@fastify/static";
import Fastify from "fastify";
import type { Pool } from "pg";
import { registrarEnvelope } from "./envelope.js";
import { registrarRotasPainel } from "./painel-rotas.js";
import { registrarSessoes } from "./sessoes.js";

export function buildApp(
	checkDatabase: () => Promise<void>,
	pool?: Pool,
	ambiente?: string,
) {
	if ((pool === undefined) !== (ambiente === undefined)) {
		throw new Error("Pool e ambiente devem ser informados em conjunto.");
	}
	const app = Fastify();
	app.get("/api/prontidao", async (_request, reply) => {
		try {
			await checkDatabase();
			return { banco: "disponivel" };
		} catch {
			return reply.code(503).send({ banco: "indisponivel" });
		}
	});
	if (pool && ambiente) {
		registrarSessoes(app, pool, ambiente);
		registrarEnvelope(app, pool, ambiente);
		registrarRotasPainel(app, pool, ambiente);
	}
	app.register(staticFiles, {
		root: fileURLToPath(new URL("../painel/", import.meta.url)),
	});
	return app;
}
