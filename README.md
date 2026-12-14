# NEXUS AI — primeira versão

Núcleo enxuto de atendimento multi-tenant e agendamento. A Matriz mantém o
PostgreSQL, a API n8n, a idempotência do buffer de mensagens e as permissões
por `tenant_id`.

## Estrutura

- `src/` — regras de domínio, segurança, LGPD, observabilidade e testes Jest.
- `workflows/` — entrada, consulta/criação de agenda, confirmação e handoff.
- `database/` — schema PostgreSQL final.
- `migrations/` — RLS, permissões, auditoria e deduplicação (`016_message_buffer`).
- `prompts/` e `scripts/` — prompt multi-tenant e compilador verificável.
- `docs/CONSOLIDACAO-3-1.md` — decisão de consolidação e limites de escopo.

## Executar

```bash
npm ci
npm test
npm run lint
node scripts/node-compila-prompt.js dr-joao-jose
```

Os testes não exigem PostgreSQL ou credenciais externas. A execução real dos
workflows exige n8n, PostgreSQL e credenciais configuradas fora do repositório.

## Limites desta versão

Hiberius e ZapFlow são referências seletivas de arquitetura/UX; não são
dependências. O repositório não incorpora código do MUSE, cuja licença não foi
identificada. CRM, financeiro, estoque, Supabase, SQLite e Baileys estão fora
do escopo.
