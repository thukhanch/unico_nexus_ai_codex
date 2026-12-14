# Consolidação 3.1

## Decisão

A base canônica é `nexus-ia-matriz-universal`, commit `70a4aa2`. Ela mantém
Fastify/TypeScript na API, PostgreSQL nas migrations `001`–`006`, painel
React/Vite, envelope HMAC, sessões persistidas, autorização por papel e
idempotência de comandos.

Hiberius MIT é apenas referência seletiva para Calendar/OAuth. ZapFlow MIT é
apenas referência seletiva de UX. Nenhum desses projetos é dependência e
nenhum código externo foi incorporado.

MUSE não tem licença identificada para reutilização. Não há código do MUSE no
alvo.

## Invariantes preservados

- `tenantId` é resolvido no servidor pelo vínculo autenticado da sessão ou
  pelo executor/credencial do envelope; o payload não escolhe a empresa.
- Todas as consultas de domínio recebem o `tenantId` autenticado e mantêm as
  chaves compostas e referências do schema PostgreSQL.
- Comandos do painel usam `Idempotency-Key`, hash da requisição, lock
  transacional e recibo persistente por empresa/ator.
- Migrations são aplicadas em ordem, com hash, lock advisory e rollback
  transacional.
- O workflow versionado é apenas a referência sanitizada inativa; não foram
  trazidos os workflows antigos da base anterior.

## Escopo e referências

O alvo contém somente a base versionada do commit correto e este registro de
decisão. Não foram adicionados Supabase, SQLite, Baileys ou código de MUSE.
CRM, financeiro e estoque não recebem novas integrações nesta consolidação.

O caminho verificável é API autenticada → sessão/envelope → tenant derivado no
servidor → autorização → operação PostgreSQL idempotente. Calendar/OAuth e a
UX externa permanecem referências para uma fase posterior, sem alegação de
integração operacional.

## Evidência e pendências

As provas obrigatórias são `npm test`, `npm run test:g2`, `npm run test:g3`,
`python3 checks/g3-ambientes.py`, `npm run check` e `git diff --check`.
Testes que exigem PostgreSQL 16 descartável ou Docker devem ser reportados
separadamente quando o ambiente não os disponibilizar.
