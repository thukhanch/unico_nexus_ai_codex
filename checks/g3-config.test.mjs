import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { access, stat } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";

const serverPath = fileURLToPath(
	new URL("../dist/api/server.js", import.meta.url),
);
const listenMarker = "G3_TEST_LISTEN_INTERCEPTED";
const timeoutMs = 15000;

const baseEnv = {
	MATRIZ_AMBIENTE: "local",
	PGHOST: "db-g3.invalid",
	PGDATABASE: "nexus",
	PGUSER: "nexus_api",
	PGPASSWORD: "G3_FAKE_PASSWORD_SENTINEL",
};

const bootstrap = `
import net from "node:net";
import { pathToFileURL } from "node:url";

net.Server.prototype.listen = function () {
	process.stdout.write("${listenMarker}\\n");
	process.exitCode = 0;
	setImmediate(() => process.exit(0));
	return this;
};

await import(pathToFileURL(process.argv[1]).href);
`;

function runServer(env, target = serverPath) {
	return new Promise((resolve, reject) => {
		let timedOut = false;
		const child = spawn(
			process.execPath,
			["--input-type=module", "-e", bootstrap, target],
			{
				env: { PATH: process.env.PATH, ...env },
				stdio: ["ignore", "pipe", "pipe"],
			},
		);
		let stdout = "";
		let stderr = "";
		const timer = setTimeout(() => {
			timedOut = true;
			child.kill("SIGKILL");
		}, timeoutMs);
		child.stdout.setEncoding("utf8").on("data", (chunk) => {
			stdout += chunk;
		});
		child.stderr.setEncoding("utf8").on("data", (chunk) => {
			stderr += chunk;
		});
		child.once("error", (error) => {
			clearTimeout(timer);
			reject(error);
		});
		child.once("close", (code, signal) => {
			clearTimeout(timer);
			resolve({ code, signal, stdout, stderr, timedOut });
		});
	});
}

function outputOf(result) {
	return `${result.stdout}\n${result.stderr}`;
}

function configValues(env) {
	return Object.values(env).filter(
		(value) => typeof value === "string" && value.trim().length > 0,
	);
}

function assertConfigRejected(result, fields, sentinels = []) {
	const output = outputOf(result);
	assert.equal(result.timedOut, false, `processo excedeu ${timeoutMs} ms`);
	assert.notEqual(
		result.code,
		0,
		"configuração inválida deve encerrar com erro",
	);
	assert.doesNotMatch(output, new RegExp(listenMarker));
	for (const field of fields) {
		assert.ok(output.includes(field), `diagnóstico deve citar ${field}`);
	}
	for (const sentinel of sentinels) {
		assert.ok(
			!output.includes(sentinel),
			`diagnóstico expôs valor: ${sentinel}`,
		);
	}
}

test("artefato compilado existe para a prova black-box", async () => {
	await access(serverPath);
	assert.ok((await stat(serverPath)).size > 0);
});

for (const environment of ["local", "integracao", "staging", "producao"]) {
	test(`ambiente ${environment} válido chega ao limite de startup sem abrir porta`, async () => {
		const result = await runServer({
			...baseEnv,
			MATRIZ_AMBIENTE: environment,
		});
		assert.equal(result.timedOut, false, `processo excedeu ${timeoutMs} ms`);
		assert.equal(result.code, 0, outputOf(result));
		assert.ok(result.stdout.includes(listenMarker), outputOf(result));
		assert.ok(!outputOf(result).includes(baseEnv.PGPASSWORD));
	});
}

test("ambiente ausente reprova antes do bind e sem imprimir valores", async () => {
	const env = { ...baseEnv };
	delete env.MATRIZ_AMBIENTE;
	assertConfigRejected(
		await runServer(env),
		["MATRIZ_AMBIENTE"],
		configValues(env),
	);
});

test("ambiente inválido reprova citando o campo, sem imprimir o valor", async () => {
	const invalid = "G3_INVALID_ENV_SENTINEL";
	assertConfigRejected(
		await runServer({ ...baseEnv, MATRIZ_AMBIENTE: invalid }),
		["MATRIZ_AMBIENTE"],
		configValues({ ...baseEnv, MATRIZ_AMBIENTE: invalid }),
	);
});

for (const field of ["PGHOST", "PGDATABASE", "PGUSER", "PGPASSWORD"]) {
	for (const value of [undefined, "   "]) {
		test(`${field} ${value === undefined ? "ausente" : "branco"} reprova sem bind`, async () => {
			const env = { ...baseEnv };
			if (value === undefined) delete env[field];
			else env[field] = value;
			assertConfigRejected(await runServer(env), [field], configValues(env));
		});
	}
}

test("banco trocado reprova sem expor valor", async () => {
	const database = "G3_WRONG_DATABASE_SENTINEL";
	assertConfigRejected(
		await runServer({ ...baseEnv, PGDATABASE: database }),
		["PGDATABASE"],
		configValues({ ...baseEnv, PGDATABASE: database }),
	);
});

test("papel trocado reprova sem expor valor", async () => {
	const role = "G3_WRONG_ROLE_SENTINEL";
	assertConfigRejected(
		await runServer({ ...baseEnv, PGUSER: role }),
		["PGUSER"],
		configValues({ ...baseEnv, PGUSER: role }),
	);
});

test("contraprova: servidor inexistente não satisfaz rejeição de configuração", async () => {
	const missingServer = `${serverPath}.missing`;
	const result = await runServer(baseEnv, missingServer);
	assert.notEqual(result.code, 0);
	assert.throws(
		() => assertConfigRejected(result, ["PGPASSWORD"], [baseEnv.PGPASSWORD]),
		/diagnóstico deve citar PGPASSWORD/,
	);
});
