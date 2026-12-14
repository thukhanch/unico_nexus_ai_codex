import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildApp } from "../dist/api/app.js";

test("painel e prontidão compartilham a API", async (t) => {
	const app = buildApp(async () => {});
	t.after(() => app.close());
	assert.deepEqual((await app.inject("/api/prontidao")).json(), {
		banco: "disponivel",
	});
	const page = await app.inject("/");
	assert.equal(page.statusCode, 200);
	const script = page.body.match(/src="([^"]+\.js)"/)?.[1];
	assert.ok(script);
	assert.equal((await app.inject(script)).statusCode, 200);
});
test("indisponibilidade do banco produz 503", async (t) => {
	const app = buildApp(async () => {
		throw Error("teste");
	});
	t.after(() => app.close());
	const r = await app.inject("/api/prontidao");
	assert.equal(r.statusCode, 503);
	assert.deepEqual(r.json(), { banco: "indisponivel" });
});

function validar(w) {
	assert.equal(w.active, false);
	assert.ok(w.nodes.length);
	const names = new Set(w.nodes.map((n) => n.name));
	assert.equal(names.size, w.nodes.length);
	for (const [origem, links] of Object.entries(w.connections)) {
		assert.ok(names.has(origem));
		for (const groups of Object.values(links))
			for (const edge of groups.flat()) assert.ok(names.has(edge.node));
	}
}
for (const file of [
	"workflows/bruno-matriz-sanitizada.json",
	"test/g0-05/receptor.json",
]) {
	test(file, () => validar(JSON.parse(readFileSync(file, "utf8"))));
}
test("conexão para nó inexistente reprova", () => {
	assert.throws(() =>
		validar({
			active: false,
			nodes: [{ name: "Entrada" }],
			connections: { Entrada: { main: [[{ node: "Ausente" }]] } },
		}),
	);
});
