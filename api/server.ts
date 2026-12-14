import { createRequire } from "node:module";
import pg from "pg";
import { buildApp } from "./app.js";

const require = createRequire(import.meta.url);
require("../../banco/runtime-config.cjs").validateRuntimeConfig();
const ambiente = process.env.MATRIZ_AMBIENTE;

const pool = new pg.Pool({
	connectionTimeoutMillis: 3000,
	query_timeout: 3000,
});
pool.on("error", () =>
	console.error("Conexão ociosa com PostgreSQL interrompida."),
);
const app = buildApp(
	async () => {
		await pool.query("SELECT 1");
	},
	pool,
	ambiente,
);
app.addHook("onClose", async () => {
	await pool.end();
});
for (const signal of ["SIGTERM", "SIGINT"])
	process.once(signal, () => void app.close());
await app.listen({ host: "0.0.0.0", port: 3000 });
console.info("API local iniciada.");
