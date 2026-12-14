import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import pg from "pg";
import {
	hashOperatorPassword,
	normalizeOperatorLogin,
} from "../dist/api/sessoes.js";

const require = createRequire(import.meta.url);
const { validateRuntimeConfig } = require("../banco/runtime-config.cjs");
const uuidPattern =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function parseArguments(args) {
	const values = new Map();
	for (let index = 0; index < args.length; index += 2) {
		const name = args[index];
		const value = args[index + 1];
		if (!["--tenant", "--login"].includes(name) || !value || values.has(name))
			throw new Error(
				"Uso: node scripts/provision-operator.mjs --tenant UUID --login LOGIN",
			);
		values.set(name, value);
	}
	if (values.size !== 2 || !uuidPattern.test(values.get("--tenant")))
		throw new Error("Informe --tenant UUID e --login LOGIN válidos.");
	const login = normalizeOperatorLogin(values.get("--login"));
	if (!login) throw new Error("Login inválido.");
	return { tenantId: values.get("--tenant"), login };
}

function promptHidden(label) {
	if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== "function")
		throw new Error(
			"Provisionamento exige terminal interativo para proteger a senha.",
		);
	return new Promise((resolve, reject) => {
		const input = process.stdin;
		const chunks = [];
		let byteCount = 0;
		const restore = () => {
			input.off("data", onData);
			input.setRawMode(false);
			input.pause();
			process.stdout.write("\n");
		};
		const onData = (chunk) => {
			for (const byte of chunk) {
				if (byte === 3) {
					restore();
					reject(new Error("Provisionamento cancelado."));
					return;
				}
				if (byte === 10 || byte === 13) {
					restore();
					resolve(Buffer.concat(chunks).toString("utf8"));
					return;
				}
				if (byte === 8 || byte === 127) {
					if (byteCount) {
						let start = chunks.length - 1;
						while (start > 0 && (chunks[start][0] & 0xc0) === 0x80) start -= 1;
						byteCount -= chunks.length - start;
						chunks.splice(start);
					}
					continue;
				}
				if (byte >= 32 && byte !== 127) {
					chunks.push(Buffer.from([byte]));
					byteCount += 1;
					if (byteCount > 4096) {
						restore();
						reject(new Error("Senha excede o limite permitido."));
						return;
					}
				}
			}
		};
		process.stdout.write(label);
		input.setRawMode(true);
		input.resume();
		input.on("data", onData);
	});
}

async function main() {
	const { tenantId, login } = parseArguments(process.argv.slice(2));
	validateRuntimeConfig();
	if (!["local", "integracao"].includes(process.env.MATRIZ_AMBIENTE))
		throw new Error(
			"Provisionamento de operador permitido apenas em local ou integracao.",
		);
	const password = await promptHidden("Senha nova (oculta): ");
	const confirmation = await promptHidden("Confirme a senha (oculta): ");
	if (password !== confirmation) throw new Error("As senhas não coincidem.");
	const passwordHash = await hashOperatorPassword(password);
	const pool = new pg.Pool({ connectionTimeoutMillis: 3000 });
	const client = await pool.connect();
	try {
		await client.query("BEGIN");
		const tenant = await client.query(
			"SELECT id FROM public.tenants WHERE id = $1 AND status = 'active' FOR UPDATE",
			[tenantId],
		);
		if (tenant.rowCount !== 1)
			throw new Error("Empresa inexistente ou inativa.");
		const operator = await client.query(
			"INSERT INTO public.operators (login, password_hash) VALUES ($1, $2) RETURNING id",
			[login, passwordHash],
		);
		await client.query(
			"INSERT INTO public.operator_tenants (operator_id, tenant_id) VALUES ($1, $2)",
			[operator.rows[0].id, tenantId],
		);
		await client.query("COMMIT");
		console.info("Operador provisionado.");
	} catch (error) {
		await client.query("ROLLBACK").catch(() => {});
		if (error?.code === "23505") throw new Error("Login já provisionado.");
		throw error;
	} finally {
		client.release();
		await pool.end();
	}
}

if (
	process.argv[1] &&
	import.meta.url === pathToFileURL(process.argv[1]).href
) {
	main().catch((error) => {
		console.error(error.message);
		process.exitCode = 1;
	});
}
