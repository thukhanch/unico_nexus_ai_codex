# Consolidação 3.1

## Decisão

A Matriz permanece como núcleo do NEXUS: PostgreSQL, API e idempotência sustentam o MVP e suas garantias de operação.

Hiberius é mantido como referência MIT para os fluxos de Calendar e OAuth. ZapFlow é mantido como referência MIT para decisões de UX. Essas referências orientam análise e desenho; o código do NEXUS continua pertencendo a este repositório.

MUSE não possui licença identificada para reutilização. Não há cópia de código do MUSE neste repositório e nenhuma incorporação fica autorizada por esta consolidação.

## Escopo preservado

O MVP continua concentrado em atendimento, agenda, integrações necessárias e operação multi-tenant, com PostgreSQL, API e idempotência como bases técnicas. Não serão adicionados CRM, financeiro ou estoque nesta etapa.

## Limites

As referências externas não constituem dependências nem comprovam compatibilidade operacional. Qualquer uso futuro deve ser avaliado por licença, origem do código, segurança, manutenção e aderência ao contrato do MVP.

## Primeira versão entregue

Foram trazidos somente os arquivos versionados necessários da Matriz para o
núcleo Node/n8n, PostgreSQL, migrations, prompts e testes. O painel, a
migração de billing, infra de deploy, sessões locais e artefatos não foram
copiados. As referências externas não adicionam código ao NEXUS.

O caminho normal verificável é: prompt multi-tenant → workflow de atendimento →
consulta/criação de evento no Calendar → confirmação, com isolamento por
`tenant_id` e deduplicação no buffer PostgreSQL. Testes locais cobrem as regras
sem depender de credenciais ou serviços externos.
