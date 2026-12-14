# prompts/ — Prompts do LLM

Sistema de prompts multi-tenant: um prompt base genérico + configs por profissional.

## Estrutura

```
prompts/
├── base-prompt.md          ← Prompt genérico com variáveis {{ }}
└── tenants/
    └── dr-joao-jose.yaml   ← Config específica do profissional
```

## Como funciona

1. `base-prompt.md` define comportamento, fluxo e regras universais
2. `tenants/<nome>.yaml` define dados do profissional (nome, especialidade, horários, regras específicas)
3. Script `scripts/node-compila-prompt.js` faz merge: base + tenant → system prompt final

## Variáveis do base-prompt

Variáveis no formato `{{ variavel }}` são substituídas pelos valores do YAML do tenant:
- `{{ doctor_name }}` — nome do profissional
- `{{ specialty }}` — especialidade
- `{{ working_hours }}` — horários de atendimento
- `{{ slot_duration }}` — duração da consulta
- `{{ rules }}` — regras específicas do profissional

## Compilar prompt

```bash
node scripts/node-compila-prompt.js dr-joao-jose
```

## Regras

- Nunca hardcodar dados de profissional no base-prompt.md
- Novo profissional = novo YAML em `tenants/`
- Testar prompt compilado antes de deploy

---

*Atualizado: 2026-11-18*
