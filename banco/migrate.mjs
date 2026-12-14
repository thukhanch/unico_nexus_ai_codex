import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import pg from "pg";

const directory = new URL("./migrations/", import.meta.url);
const names = (await readdir(directory)).sort();
if (!names.length) throw new Error("Nenhuma migration encontrada.");
const files = [];
for (const [index, name] of names.entries()) {
	const prefix = String(index + 1).padStart(3, "0");
	if (!name.startsWith(`${prefix}-`) || !/^\d{3}-[a-z0-9-]+\.sql$/.test(name)) {
		throw new Error("Sequência inválida de migrations.");
	}
	const sql = await readFile(new URL(name, directory), "utf8");
	files.push({
		name,
		sql,
		hash: createHash("sha256").update(sql).digest("hex"),
	});
}

const client = new pg.Client({ connectionTimeoutMillis: 5000 });
await client.connect();
try {
	const target = await client.query(
		"SELECT current_database() AS db, current_user AS role",
	);
	if (target.rows[0].db !== "nexus" || target.rows[0].role !== "nexus_api") {
		throw new Error("A migração requer o banco nexus e o papel nexus_api.");
	}
	await client.query("SELECT pg_advisory_lock(720012, 2)");
	await client.query(`CREATE TABLE IF NOT EXISTS public.schema_migrations (
    name text PRIMARY KEY, sha256 text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now()
  )`);
	const applied = await client.query(
		"SELECT name, sha256 FROM public.schema_migrations ORDER BY name",
	);
	for (const [i, row] of applied.rows.entries()) {
		if (files[i]?.name !== row.name || files[i].hash !== row.sha256) {
			throw new Error(
				"Histórico divergente de migrations. Verifique a revisão do projeto.",
			);
		}
	}
	for (const { name, sql, hash } of files.slice(applied.rows.length)) {
		await client.query("BEGIN");
		try {
			await client.query(sql);
			await client.query(
				"INSERT INTO public.schema_migrations(name,sha256) VALUES ($1,$2)",
				[name, hash],
			);
			await client.query("COMMIT");
			console.info("Migration aplicada:", name);
		} catch (error) {
			await client.query("ROLLBACK");
			throw new Error(
				`Falha em ${name} (${error.code || "sem código SQL"}): ${error.message}`,
			);
		}
	}
} finally {
	await client.end();
}
