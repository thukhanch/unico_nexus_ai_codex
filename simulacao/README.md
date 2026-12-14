# Simulacao do workflow da Matriz Universal

Esta pasta executa uma simulacao deterministica da arquitetura aprovada.

Os 13 cenarios desta pasta sao smoke tests da logica central. Eles nao representam os 261 cenarios da matriz completa de planejamento.

A simulacao seca dos 261 cenarios pode ser executada com

```text
node simulate-261-planning.mjs
```

Ela valida cobertura de workflow, controle, gates e estados esperados. Nao chama n8n, PostgreSQL, Evolution API, Google Calendar ou e-mail.

## Executar

```text
node workflow-simulation.mjs
```

## Cobertura atual

- webhook duplicado;
- mensagens `fromMe`;
- criacao de reserva;
- idempotencia;
- timeout depois da criacao no Calendar;
- concorrencia no mesmo horario;
- limite de duas reservas;
- cancelamento por telefone diferente;
- remarcacao;
- falha de aviso;
- handoff humano;
- falha na leitura do resumo;
- isolamento entre empresas.

## Limite da prova

Os provedores sao falsos e o armazenamento e em memoria. O resultado comprova o comportamento do desenho sob os cenarios simulados. Ele nao comprova a compatibilidade real da Evolution API, do Google Calendar, do e-mail, do PostgreSQL ou do n8n.

O resultado executado fica em `simulation-report.json`.

O resultado dos 261 cenarios fica em `simulation-report-261.json` e `simulation-report-261.md`.
