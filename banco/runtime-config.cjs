const environments = new Set(["local", "integracao", "staging", "producao"]);

/**
 * Startup gate for the deployed API and Docker entrypoint. The standalone
 * db:migrate command deliberately does not call this: G2 uses ephemeral
 * PostgreSQL sockets with trust authentication and no password.
 */
function validateRuntimeConfig(env = process.env) {
	const issues = [];
	if (!environments.has(env.MATRIZ_AMBIENTE)) {
		issues.push("MATRIZ_AMBIENTE ausente ou inválido.");
	}
	for (const [name, expected] of [
		["PGHOST", null],
		["PGDATABASE", "nexus"],
		["PGUSER", "nexus_api"],
		["PGPASSWORD", null],
	]) {
		const value = env[name];
		if (typeof value !== "string" || value.trim().length === 0) {
			issues.push(`${name} ausente ou em branco.`);
			continue;
		}
		if (name !== "PGPASSWORD" && /\s/.test(value)) {
			issues.push(`${name} contém espaço ou caractere em branco.`);
		}
		if (expected !== null && value !== expected) {
			issues.push(`${name} inválido.`);
		}
	}
	if (issues.length) {
		console.error(issues.join(" "));
		process.exit(1);
	}
}

module.exports = { validateRuntimeConfig };

if (require.main === module) validateRuntimeConfig();
