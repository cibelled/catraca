# Catraca

Venda de ingressos para eventos pequenos: vitrine para o participante, API para o parceiro, e gestão, painel e check-in para o organizador.

O MVP está dividido em seis features, F01 a F06. O status de cada uma está em [`docs/estado.json`](docs/estado.json).

## Como rodar

Pré-requisitos:

- `bash` no WSL, no Linux ou no macOS (Git Bash não serve)
- Docker com Compose ≥ 2.17
- Git
- Node 24 (LTS), só para o editor, o `npm install` local e as funções de apoio dos contratos; o produto roda em container

```bash
./scripts/up.sh      # sobe o produto e o banco, com a seed carregada
./scripts/down.sh    # derruba tudo e preserva os dados
./scripts/gates.sh   # tipos, lint e testes num banco separado e descartável
```

Não há `.env` nem chave de pagamento para configurar.

## Dois worktrees ao mesmo tempo

A porta e o nome do projeto Compose são configuráveis, então cada worktree tem os próprios containers, banco e gates:

```bash
CATRACA_PORTA=3101 CATRACA_PROJETO=catraca-f05 ./scripts/up.sh
CATRACA_PROJETO=catraca-f05 ./scripts/gates.sh
CATRACA_PROJETO=catraca-f05 ./scripts/down.sh
```

| Variável | Padrão | Uso |
|---|---|---|
| `CATRACA_PORTA` | `3000` | porta no host |
| `CATRACA_PROJETO` | `catraca` | nome do projeto Compose; os gates usam `<projeto>-gates` |

## Endereços

- **`$WEB`** (produto): `http://localhost:3000`
- **`$API`** (API de parceiros): `http://localhost:3000`, com as rotas sob `$API/api/partner`

Com outra `CATRACA_PORTA`, troque a porta nos dois.

| O quê | Onde |
|---|---|
| Vitrine | http://localhost:3000/ |
| Página pública de um evento, com a compra | `http://localhost:3000/eventos/{id}` |
| Ingressos do participante | http://localhost:3000/meus-ingressos |
| Entrar / criar conta | http://localhost:3000/entrar e http://localhost:3000/cadastro |
| Área do organizador | http://localhost:3000/organizador/eventos |
| Novo evento | http://localhost:3000/organizador/eventos/novo |
| Gestão de um evento (editar, publicar, cancelar, check-in e painel) | `http://localhost:3000/organizador/eventos/{id}` |
| Eventos à venda, para o parceiro | http://localhost:3000/api/partner/events (exige `X-Api-Key`) |
| Saúde | http://localhost:3000/saude |

## Credenciais de desenvolvimento

| Conta | E-mail | Senha |
|---|---|---|
| Organizador A | `org.a@example.com` | `catraca-org-a` |
| Organizador B | `org.b@example.com` | `catraca-org-b` |
| Participante | `participante@example.com` | `catraca-participante` |

Chave de parceiro (`$KEY`, enviada no cabeçalho `X-Api-Key`): `chave-parceiro-dev`.

O cadastro cria só participantes. Organizadores vêm da seed, que roda a cada início do app e restaura nome, senha e papel dessas três contas.

## Eventos

- Todo evento nasce em rascunho e só aparece na vitrine depois de publicado. Rascunho e evento de outro organizador respondem 404.
- As datas são sempre do horário de São Paulo (`-03:00`), e o preço aceita `100`, `100,00` ou `100.00`.
- Quem altera um evento passa por `comEventoTravado`, que trava a linha dele antes de tudo. Dentro dela, só se usa a conexão recebida, nunca o `pool`.

## Compra e gateway simulado

O final do cartão (16 dígitos) decide a resposta:

| Final | Resposta | Atraso |
|---|---|---|
| `0001` | aprovado | 2 a 4 s |
| `0002` e qualquer outro | recusado | 2 a 4 s |
| `0003` | aprovado | 31 a 38 s |
| `0004` | recusado | 31 a 38 s |

- **A lotação nunca estoura.** A compra trava a linha do evento e só depois conta as vagas ocupadas (pendentes + confirmados), numa consulta separada. Compras simultâneas do mesmo evento entram em fila, e cada uma enxerga as anteriores. Contar na mesma instrução da trava usaria dados de antes da espera e venderia a mais.
- **A compra não espera o gateway.** O ingresso nasce pendente, e a resposta sorteada é gravada na mesma transação, com a hora em que vence. Um worker no processo do app aplica as respostas vencidas a cada 200 ms. Reiniciar o app não perde resposta: as vencidas entram no primeiro ciclo.
- **Resposta atrasada não ressuscita ingresso.** Ela só muda ingresso pendente de evento não cancelado, e a ordem das travas é sempre evento → ingresso → resposta.
- **O número do cartão não é salvo nem logado.** Ficam só os 4 últimos dígitos.
- Os gates encurtam os atrasos com `CATRACA_GATEWAY_ESCALA=0.01`. O produto não usa essa variável.

## API de parceiros

Três rotas em JSON, sob `/api/partner`, todas com o cabeçalho `X-Api-Key`. A chave de desenvolvimento é `chave-parceiro-dev`; a variável `CATRACA_CHAVE_PARCEIRO`, no ambiente do app, a substitui.

Os exemplos usam o primeiro evento da listagem, então publique um evento com vaga antes:

```bash
API=http://localhost:3000
KEY=chave-parceiro-dev

# eventos à venda, com preço em centavos e vagas disponíveis
curl -s -H "X-Api-Key: $KEY" "$API/api/partner/events"; echo

# compra de 1 ingresso: responde 202 com o ingresso pendente, sem esperar o gateway
EVENTO=$(curl -s -H "X-Api-Key: $KEY" "$API/api/partner/events" | grep -o 'evt_[a-z0-9]*' | head -1)
COMPRA=$(curl -s -X POST -H "X-Api-Key: $KEY" -H 'Content-Type: application/json' \
  -d '{"buyerEmail":"cliente@example.com","cardNumber":"4000000000000001"}' \
  "$API/api/partner/events/$EVENTO/purchases"); echo "$COMPRA"

# situação do ingresso: pending, confirmed, declined, cancelled ou refunded
INGRESSO=$(echo "$COMPRA" | grep -o 'tkt_[a-z0-9]*')
curl -s -H "X-Api-Key: $KEY" "$API/api/partner/tickets/$INGRESSO"; echo
```

Os erros têm sempre o corpo `{"error":"..."}` e são verificados nesta ordem:

| Status | `error` | Quando |
|---|---|---|
| 401 | `unauthorized` | chave ausente ou errada, antes de ler o corpo |
| 422 | `invalid_request` | corpo inválido: não é JSON, e-mail inválido ou cartão que não é um texto de 16 dígitos |
| 404 | `event_not_available`, `ticket_not_found` | evento que não está à venda; ingresso inexistente |
| 409 | `sold_out` | sem vagas |

A API e a vitrine dividem a mesma lotação. A consulta aceita ingressos dos dois canais, mas a compra pela API não aparece em "Meus ingressos", nem quando o e-mail é o de um participante.

## Cancelamento

- Só evento publicado pode ser cancelado, pelo botão "Cancelar evento" da página de gestão, e não há volta: ele sai da vitrine, não vende, não se edita e não se publica de novo.
- Numa única transação, com o evento travado, os ingressos confirmados viram estornados e os pendentes viram cancelados. Os recusados não mudam. "Estornado" é só status: não há reembolso de fato.
- **Compras simultâneas não escapam.** As que pegaram a trava antes entram no cancelamento; as que ficaram na fila encontram o evento cancelado e são recusadas.
- **O gateway continua respondendo.** O cancelamento não apaga as respostas previstas. O worker as processa na hora marcada, sem mudar o status do ingresso.
- O formulário envia só a ação, sem versão do evento. Por isso uma página aberta antes das últimas compras cancela normalmente e inclui essas compras.

## Check-in e painel

Os dois ficam na página de gestão do evento.

O check-in recebe o código do ingresso, em maiúsculas ou minúsculas. A primeira situação verdadeira desta lista decide a mensagem:

1. O código não existe ou é de outro evento: `Ingresso inválido para este evento`
2. O evento está cancelado: `Evento cancelado`
3. O ingresso está pendente ou foi recusado: `Ingresso não confirmado`
4. O ingresso já entrou: `Ingresso já utilizado`
5. Nenhuma das anteriores: `Entrada liberada`

- Só `Entrada liberada` grava alguma coisa. O check-in trava o evento, então o mesmo código lido em duas portas ao mesmo tempo libera uma entrada só.
- O campo continua disponível em evento cancelado e segue a mesma lista.
- O painel conta vitrine e API juntas, numa consulta só. A receita soma o preço pago em cada ingresso confirmado, não o preço atual do evento.
- Depois de um cancelamento, os confirmados passam para Estornados e saem de Confirmados, Check-ins e Receita.

## Mapa dos artefatos

| Artefato | Onde |
|---|---|
| Entrada dos agentes: comandos, regras e mapa | [`AGENTS.md`](AGENTS.md); o [`CLAUDE.md`](CLAUDE.md) só aponta para ele |
| Brief original | [`docs/brief.md`](docs/brief.md) |
| PRD: features, dependências, waves e critérios | [`docs/PRD.md`](docs/PRD.md) |
| Estado do projeto: status e último relatório de cada feature | [`docs/estado.json`](docs/estado.json) |

Cada feature tem uma pasta com `spec.md`, `plano.md` e `contrato.md`. Os relatórios de avaliação ficam na subpasta `avaliacoes/`, criada na primeira avaliação.

| Feature | Wave | Pasta | PR |
|---|---|---|---|
| F01 — Harness, seed, contas e acesso | W1 | [`docs/features/F01/`](docs/features/F01/) | [#1](https://github.com/cibelled/catraca/pull/1) |
| F02 — Eventos, vitrine e página de gestão | W2 | [`docs/features/F02/`](docs/features/F02/) | [#2](https://github.com/cibelled/catraca/pull/2) |
| F03 — Compra, gateway simulado e Meus ingressos | W3 | [`docs/features/F03/`](docs/features/F03/) | [#3](https://github.com/cibelled/catraca/pull/3) |
| F04 — API de parceiros | W4, paralela | [`docs/features/F04/`](docs/features/F04/) | [#4](https://github.com/cibelled/catraca/pull/4) |
| F05 — Cancelamento de evento | W4, paralela | [`docs/features/F05/`](docs/features/F05/) | [#5](https://github.com/cibelled/catraca/pull/5) |
| F06 — Check-in e painel | W5 | [`docs/features/F06/`](docs/features/F06/) | [#6](https://github.com/cibelled/catraca/pull/6) |

### Wave paralela

A F04 ([PR #4](https://github.com/cibelled/catraca/pull/4)) e a F05 ([PR #5](https://github.com/cibelled/catraca/pull/5)) foram implementadas ao mesmo tempo, cada uma na própria branch e worktree. O primeiro commit de cada PR é anterior ao último commit do outro, no horário de São Paulo em 28/12/2026:

| PR | Primeiro commit | Último commit |
|---|---|---|
| #4 (F04) | 12:24:41 | 13:33:01 |
| #5 (F05) | 12:24:53 | 13:37:15 |

### Código

| Caminho | Conteúdo |
|---|---|
| `scripts/` | subir, derrubar e rodar os gates |
| `compose.yml`, `compose.gates.yml`, `Dockerfile` | produto, gates e imagens |
| `src/main.ts`, `src/app.ts` | inicialização (migrações → seed → servidor → worker) e montagem do app |
| `src/auth/` | contas, sessão e guardas de acesso |
| `src/eventos/` | eventos: regras, trava, vitrine e página de gestão |
| `src/ingressos/` | compra, gateway simulado, worker e Meus ingressos |
| `src/api/` | API de parceiros |
| `src/cancelamento/` | cancelamento de evento |
| `src/checkin/` | check-in e painel |
| `src/web/` | layout, formatos e utilitários de HTTP |
| `src/migracoes/` | SQL versionado, aplicado em ordem de nome |
| `test/` | testes que rodam nos gates |

## Decisões

### Stack

**Node 24 com TypeScript, Fastify, Postgres 17 e Docker Compose.** As páginas são HTML gerado no servidor, sem framework de front-end nem etapa de build no navegador.

- O Postgres dá transação e trava de linha, que são a base da garantia de lotação.
- O `app.inject()` do Fastify testa as rotas por inteiro sem abrir porta, e os escopos de plugin isolam as regras de erro da API das páginas HTML.
- Recarregar a página basta para ver o status novo, então HTML no servidor resolve. Também permite que os contratos confiram as telas com `curl` e `grep`.
- Tudo roda em container, inclusive os gates. Quem avalia não instala dependências.

### R07 sob concorrência

**A linha do evento é a fila.** Toda operação que muda vagas ou ingressos (compra, edição, cancelamento, check-in e resposta do gateway) abre uma transação e trava primeiro a linha do evento, com `SELECT ... FOR UPDATE`.

- As vagas ocupadas são contadas depois da trava, numa consulta separada. Em READ COMMITTED, essa consulta enxerga o que as compras anteriores da fila gravaram. Contar na mesma instrução da trava usaria dados de antes da espera e venderia a mais.
- A ordem das travas é sempre evento → ingresso → resposta do gateway, o que evita deadlock.
- O custo é que as compras do mesmo evento passam uma por vez. Eventos diferentes não se esperam, e para eventos pequenos isso basta.
- A prova está nos gates: 20 rodadas de 30 compras simultâneas para 5 vagas, além de compras misturadas com edição de lotação, cancelamento e respostas do gateway. Os contratos repetem a rajada por HTTP no produto.

### Gateway assíncrono

**A resposta futura é gravada no banco junto com a compra.** A transação que cria o ingresso pendente também grava em `respostas_gateway` o resultado e a hora em que ele vence. Um worker no processo do app aplica as respostas vencidas a cada 200 ms.

- Um `setTimeout` perderia as respostas se o app reiniciasse. Com a tabela, as vencidas entram no primeiro ciclo depois da volta.
- A resposta só muda ingresso pendente de evento não cancelado. Por isso ela pode chegar depois do cancelamento sem desfazer nada.
- O brief dá de 2 a 5 s aos cartões rápidos, mas exige a confirmação em até 5 s. O sorteio vai de 2 a 4 s para sobrar tempo ao worker.

### Isolamento da avaliação

**Quem implementa não avalia.** Cada avaliação roda em outra sessão ou num subagente novo, que julga o produto rodando pelos itens do contrato, com o PRD como referência.

- O avaliador não usa o código nem os testes como fonte. Cada relatório registra o commit avaliado, a ferramenta, o modelo, a evidência de cada item e o que mais o avaliador chegou a ver, como títulos de commits.
- Relatório commitado não muda. Uma nova avaliação gera um arquivo novo.
- O contrato só pode mudar antes da avaliação, no mesmo PR, e nunca para fazer um relatório passar.
- O isolamento é de contexto, não de modelo: implementador e avaliador usaram Claude Code com o mesmo modelo.
