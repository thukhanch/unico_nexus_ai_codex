# Matriz Universal da NEXUS IA

A decisão de consolidação e os limites da primeira versão estão em
[`docs/CONSOLIDACAO-3-1.md`](docs/CONSOLIDACAO-3-1.md).

Fundação G1 no WSL. O painel React/Vite é servido pelo Fastify. A rota de prontidão consulta o PostgreSQL com o usuário da API. O n8n usa outro banco e outra credencial. Os workflows de negócio e os ensaios externos ficam nos gates correspondentes.

## Preparar e verificar

Use Node.js 24.22.3, npm, Python 3 e Docker com Compose. Na raiz:

```bash
npm ci
npm test
python3 simulacao/aceite-logico/executar.py
```

A suíte local verifica formatação, lint, tipos, build, entrega do painel e regras estruturais dos exports n8n. A regressão de planejamento usa fixtures. Em GitHub Actions, o mesmo conjunto roda em push e pull request. Os JSONs em workflows e test/g0-05 ficam fora da carga automática do n8n.

## Iniciar, parar e retomar

No WSL, use a entrada abaixo. O comando `preparar` cria credenciais exclusivas para o ambiente e recusa sobrescrever um arquivo existente. Se o ambiente local já tem volumes, reutilize o arquivo original do G1 em `~/.local/share/nexus-ia/g1.env` com permissão 0600. Se ele estiver ausente, recupere-o antes de iniciar os volumes existentes.

```bash
scripts/ambiente local preparar
scripts/ambiente local verificar
scripts/ambiente local iniciar
scripts/ambiente local estado
scripts/ambiente local parar
```

A preparação consulta os volumes no daemon local e recusa gerar chaves se houver dados anteriores. O comando exige um socket Unix local. A prova reproduzível de configuração, com quatro arquivos fictícios e sem iniciar serviços, roda com `python3 checks/g3-ambientes.py`.

Cada ambiente usa projeto, rede e volumes próprios. A seleção determina o arquivo privado, independentemente de senhas exportadas no shell. Integração, staging e produção usam respectivamente `integracao.env`, `staging.env` e `producao.env` no mesmo diretório privado. A operação local conserva o nome de projeto `nexus-matriz-teste`. PostgreSQL fica na rede interna. Painel e editor escutam no loopback, com portas 4310/5679 (local), 4311/5680 (integração), 4312/5681 (staging) e 4313/5682 (produção). O endpoint de prontidão é `/api/prontidao`. A configuração de produção está disponível para inspeção local. A publicação depende do aceite do piloto.

Cada arquivo privado contém senhas independentes de PostgreSQL/n8n e duas chaves HMAC de 32 bytes exclusivas do ambiente, em Base64. O Compose entrega as chaves somente à API como `NEXUS_ENVELOPE_SECRET__<AMBIENTE>__N8N__<KEY_ID>`, com `KEY_ID` `PRIMARY` e `SECONDARY`; o código transforma nomes para maiúsculas. Mantenha os valores fora do repositório, workflows, exportações e logs. No n8n, cadastre o segredo correspondente em uma credencial armazenada pelo n8n, protegida por `N8N_ENCRYPTION_KEY`. A referência no banco guarda apenas ambiente, executor `n8n`, `key_id`, empresa, conta e validade. Não reutilize chave entre ambientes.

Os volumes pertencem ao projeto Compose. As senhas iniciais do PostgreSQL são aplicadas na primeira inicialização do volume. Para restaurar, use outro projeto e um volume vazio, confira os volumes efetivos e os papéis, suba apenas o PostgreSQL e aplique o backup custom com `pg_restore --exit-on-error --single-transaction`. Confira contagens e isolamento antes de iniciar consumidores. O aceite completo de restauração dos dados de negócio pertence aos gates de dados e integração.

## Arquivos

- `api/`, `painel/`, `banco/` e `compose.yaml` compõem o ambiente de construção.
- `checks/` contém testes da fundação e uma fixture sintética.
- `simulacao/` conserva o acervo lógico e o catálogo versionado.
- `MATRIZ-UNIVERSAL-NEXUS-IA.md` é a exportação histórica do planejamento de 11/12/2026.
- `AGENTS.md` aponta ao cronograma de decisões. A liberação de G1 é restrita à fundação local. WhatsApp, OAuth do Calendar e e-mail aguardam provas próprias antes do piloto.

## Persistência e prova do G2

As migrations SQL versionadas em `banco/migrations/` são aplicadas na inicialização da API, inclusive em volumes da fundação G1. O processo exige o par banco `nexus` e papel `nexus_api`. O executor serializa aplicações concorrentes, registra o SHA-256 do arquivo e confirma cada versão na mesma transação que cria os objetos. Para evoluir uma versão já aplicada, acrescente um novo arquivo numerado.

A suíte de integração requer Node, as dependências do projeto e os binários de servidor e cliente PostgreSQL 16, incluindo as extensões utilizadas pelas migrations. No WSL, execute como usuário comum:

```bash
npm ci
npm test
npm run test:g2
python3 simulacao/aceite-logico/executar.py
```

O comando G2 cria dois clusters efêmeros com sockets em diretórios privados, sem portas TCP, e inicializa os papéis de G1. Ele verifica reexecução, integridade das migrations, rollback, concorrência do domínio e restauração em um segundo cluster vazio. Ao terminar, encerra exclusivamente esses clusters. Os testes usam dados fictícios. A integração real do webhook e do Calendar pertence a fases posteriores.

A migração 001 concentra cadastros e o espelho restrito `nexus.lead_captures`. A entrada futura deve resolver a conta autenticada no servidor e usar `capture_lead`, conversa e mensagem na mesma transação. A exclusão cabível conserva um recibo mínimo para impedir recaptura por replay. O calendário externo mantém o mesmo vínculo ao ser reativado.

A migração 002 reúne as reservas, os bloqueios, a lista de espera e as operações de agenda. A admissão de reserva usa `READ COMMITTED`, um intervalo protegido e uma chave por empresa e telefone. O chamador guarda o identificador planejado do evento antes da escrita externa. Uma remarcação incerta protege o intervalo original e o proposto até reconciliar ambos. O PostgreSQL verifica as referências dos recibos; o adaptador deve obter esses recibos do provedor.

A migração 003 contém conversas, lotes, mensagens, lembretes, handoffs, preferências e auditoria. As mensagens de saída formam a fila persistente (outbox). Vincule mensagens recebidas somente a lotes em espera. Ao concluir, forneça a mesma identidade de tentativa que o banco concedeu ao processador. O handoff invalida saídas automáticas afetadas. As credenciais de gravação são exclusivas do serviço; a autorização de cada chamada do painel entra nos gates G3/G4.

## Segurança e envelope G3

A migração 004 cria operadores, vínculos operador-empresa e sessões persistidas. O script abaixo solicita a senha sem eco e só aceita ambientes `local` e `integracao`; exige uma empresa ativa existente. Nunca passe a senha como argumento ou variável de shell.

```bash
npm run build
node scripts/provision-operator.mjs --tenant <UUID-da-empresa> --login <login>
```

`POST /api/sessoes/login` cria cookie `HttpOnly`, `SameSite=Strict`, limitado a oito horas. `GET /api/sessoes` valida sessão, operador, vínculo e empresa no PostgreSQL. `POST /api/sessoes/logout` revoga a sessão. O servidor deriva `tenantId` da sessão; corpo e cabeçalhos do cliente não escolhem a empresa.

A migração 005 guarda metadados de chaves e recibos anti-replay, nunca o segredo. `POST /api/interna/identidade` aceita Envelope v1 com HMAC-SHA-256, janela de validade máxima de cinco minutos, IDs de requisição/correlação e corpo JSON. A chave é procurada na API por `NEXUS_ENVELOPE_SECRET__<AMBIENTE>__<EXECUTOR>__<KEY_ID>`; o sufixo `_FILE` aponta para um arquivo Base64 absoluto contendo exatamente 32 bytes. A rotação mantém duas referências válidas durante a sobreposição: crie a credencial `secondary` no banco e no n8n, valide chamadas com a nova chave, revogue `primary`, depois substitua a chave antiga em uma janela controlada. O arquivo mantém chaves separadas de todos os outros ambientes. A reentrega do mesmo `request_id` no ambiente/executor retorna conflito. O envelope atual resolve identidade autorizada; não substitui autorização específica de cada operação, que cabe às rotas de domínio.

O receptor Evolution aprovado fica em `test/g0-05/receptor.json`: webhook `POST` com `headerAuth`, resposta dedicada e workflow inativo no repositório. A evidência G0-05 registra POST sintético originado no contêiner Evolution: sem chave e com chave inválida, 403; com chave de ensaio, 200 e o mesmo ID fictício. Isso comprova transporte autenticado no ensaio. Header authentication comprova posse da chave do receptor, não a identidade criptográfica do remetente Evolution; o payload também não pode definir empresa ou conta. O pareamento e uma mensagem de aparelho real continuam pendentes e não são parte deste ensaio.

Para testar as migrations G3 em PostgreSQL 16 descartável, executar `npm run test:g3`. O teste cria clusters locais efêmeros e usa apenas empresas, usuários, chaves e mensagens sintéticos. `npm test`, `npm run test:g2` e `python3 checks/g3-ambientes.py` cobrem, respectivamente, fundação/API, persistência G2 mais compatibilidade de migrations e resolução segura do Compose sem iniciar serviços.
