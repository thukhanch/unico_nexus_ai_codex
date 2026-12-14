import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";

function Painel() {
	const [status, setStatus] = useState("Consultando");
	useEffect(() => {
		const controller = new AbortController();
		async function consultar() {
			try {
				const r = await fetch("/api/prontidao", { signal: controller.signal });
				const dados = await r.json();
				setStatus(
					r.ok && dados.banco === "disponivel" ? "Disponível" : "Indisponível",
				);
			} catch {
				if (!controller.signal.aborted) setStatus("Indisponível");
			}
		}
		void consultar();
		return () => controller.abort();
	}, []);
	return (
		<>
			<header>NEXUS IA</header>
			<section>
				<h1>Matriz Universal</h1>
				<p>Ambiente local de teste</p>
				<dl>
					<dt>Banco de dados</dt>
					<dd aria-live="polite">{status}</dd>
				</dl>
			</section>
		</>
	);
}
const root = document.getElementById("root");
if (root) createRoot(root).render(<Painel />);
