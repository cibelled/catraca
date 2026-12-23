# PRD — Catraca (MVP)

Fonte: `docs/brief.md`. Este PRD é a referência para specs, planos, contratos e avaliações. Uma spec não pode contradizer um critério daqui; se precisar mudar, muda primeiro o PRD.

## 1. Visão

A Catraca vende ingressos para eventos pequenos (shows em bar, workshops, meetups). O organizador cria o evento, publica e acompanha as vendas. O participante compra pela vitrine e o parceiro compra pela API. Na porta, o organizador faz o check-in. O MVP precisa que as regras R01 a R13 continuem valendo **quando as features se encontram**: lotação sob concorrência, cancelamento contra respostas atrasadas do gateway e painel somando os dois canais de venda.

## 2. Usuários

| Papel | Como existe | O que faz |
|---|---|---|
| Visitante | sem login | vê a vitrine |
| Participante | cria a própria conta (nome, e-mail, senha) | entra, sai, compra 1 ingresso por compra e vê "Meus ingressos" |
| Organizador | só pela seed | cria, edita, publica e cancela os próprios eventos, faz check-in e vê o painel |
| Parceiro | chave `X-Api-Key` | lista eventos, compra e consulta ingressos pela API |

## 3. Decisões de base

- Node LTS + TypeScript, Fastify com HTML renderizado no servidor, Postgres e Docker Compose. Fora o Node, todo runtime roda em container.
- Comandos: `./scripts/up.sh`, `./scripts/down.sh` e `./scripts/gates.sh` (criados na F01).
- Variáveis de ambiente do harness: `CATRACA_PORTA` (porta no host, padrão `3000`) e `CATRACA_PROJETO` (nome do projeto Compose, padrão `catraca`). Os gates usam o projeto `${CATRACA_PROJETO}-gates`. Assim, dois worktrees com valores diferentes sobem e rodam gates ao mesmo tempo, sem colisão.
- `down.sh` remove containers e redes, mas **mantém o volume do banco**. O `up.sh` seguinte preserva os dados, e a seed roda de novo sem erro.
- Fuso: `America/Sao_Paulo`. A API expõe `startsAt` em ISO 8601 com offset `-03:00`.
- Endereços padrão: `$WEB = http://localhost:3000` e `$API = http://localhost:3000`.
- Seed (valores publicados no README):

| Conta | Nome | E-mail | Senha |
|---|---|---|---|
| Organizador A | Organizador A | `org.a@example.com` | `catraca-org-a` |
| Organizador B | Organizador B | `org.b@example.com` | `catraca-org-b` |
| Participante | Participante Seed | `participante@example.com` | `catraca-participante` |
| Chave de parceiro | — | — | `chave-parceiro-dev` |

- Rotas web e nomes de campo fixados (os contratos dependem deles):

| Rota | Uso | Campos do formulário |
|---|---|---|
| `GET /` | vitrine | — |
| `GET /eventos/{id}` e `POST /eventos/{id}/comprar` | página pública do evento e compra | `numeroCartao` |
| `GET/POST /cadastro` | criar conta de participante | `nome`, `email`, `senha` |
| `GET/POST /entrar`, `POST /sair` | sessão | `email`, `senha` |
| `GET /meus-ingressos` | ingressos do participante | — |
| `GET /organizador/eventos`, `GET /organizador/eventos/novo`, `POST /organizador/eventos` | área do organizador | `nome`, `iniciaEm` (`AAAA-MM-DDTHH:MM`), `local`, `lotacao`, `preco` |
| `GET /organizador/eventos/{id}` | página de gestão (R04) | — |
| `POST /organizador/eventos/{id}` | editar | mesmos do criar |
| `POST /organizador/eventos/{id}/publicar`, `.../cancelar` | ações | — |
| `POST /organizador/eventos/{id}/checkin` | check-in | `codigo` |
| `GET /saude` | saúde (`200 {"ok":true}`) | — |

- Marcadores HTML fixados (os contratos usam `grep` neles):

| Onde | Marcador |
|---|---|
| todas as páginas | mensagem de resultado ou erro: `<p id="aviso">texto</p>`; com sessão, cabeçalho com `Olá, {nome}` |
| página de gestão | `<p data-campo="status">Status: Rascunho\|Publicado\|Cancelado</p>`, `<p data-campo="lotacao">Lotação: N</p>`, `<p data-campo="preco">Preço: R$ X</p>`; formulários `<form id="editar"`, `<form id="publicar"`, `<form id="cancelar"`, `<form id="checkin"` |
| painel | `<dd data-painel="confirmados\|pendentes\|checkins\|vagas\|receita\|estornados">valor</dd>` |
| Meus ingressos | uma linha por ingresso: `<tr data-ingresso="tkt_…"><td class="evento">…</td><td class="status">rótulo</td><td class="codigo">…</td></tr>` |
| vitrine e evento público | `<p class="esgotado">Ingressos esgotados</p>`; formulário `<form id="comprar"` |

- Valores em reais aparecem como `R$ 1.234,56`, com espaço comum (U+0020) entre `R$` e o número.
- IDs: usuário `usr_`, evento `evt_`, ingresso `tkt_`, cada um seguido de 12 caracteres `[a-z0-9]`. Código do ingresso: 8 caracteres do alfabeto `ABCDEFGHJKLMNPQRSTUVWXY23456789`, que não tem `Z`, `I`, `O`, `0` nem `1`. Por isso `ZZZZZZZZ` nunca é um código gerado.
- Gateway simulado (modo padrão), com atraso sorteado de modo uniforme:

| Final do cartão | Resposta | Atraso no modo padrão |
|---|---|---|
| 0001 | aprovado | 2.000 a 4.000 ms |
| 0002 | recusado | 2.000 a 4.000 ms |
| 0003 | aprovado | 31.000 a 38.000 ms |
| 0004 | recusado | 31.000 a 38.000 ms |
| outro | recusado | 2.000 a 4.000 ms |

  O brief diz de 2 a 5 s para os rápidos, mas o ingresso precisa estar confirmado em até 5 s; daí 2 a 4 s. Para os lentos, a faixa de 31 a 38 s tem folga contra "antes de 30 s" e "passados 45 s". Só os gates podem encurtar os atrasos, com `CATRACA_GATEWAY_ESCALA`; sem ela, vale a tabela.
- Resposta do gateway persistida: a compra grava, **na mesma transação** do ingresso, uma linha em `respostas_gateway` com o resultado sorteado e o horário previsto (`responder_em`), sem o número do cartão. Um worker no processo do app, a cada 200 ms (no máximo 250 ms), aplica as respostas vencidas. Reiniciar o app não perde resposta.
- Concorrência: compra, edição, publicação, cancelamento, check-in e resposta do gateway abrem transação e travam **primeiro** a linha do evento (`SELECT ... FOR UPDATE` em `eventos`). Só depois tocam ingressos ou respostas. A ordem é sempre a mesma: evento → ingresso → resposta do gateway.
- O ingresso grava `preco_centavos` no momento da compra. O número completo do cartão nunca é salvo nem logado; só os 4 últimos dígitos ficam guardados.

## 4. Glossário de status do ingresso

| Rótulo (UI) | Valor (API e banco) | Quando |
|---|---|---|
| pendente | `pending` | compra criada, aguardando o gateway; ocupa vaga |
| confirmado | `confirmed` | gateway aprovou; ocupa vaga |
| recusado | `declined` | gateway recusou; libera a vaga |
| cancelado | `cancelled` | estava pendente quando o evento foi cancelado |
| estornado | `refunded` | estava confirmado quando o evento foi cancelado |

O check-in não é um status: é o campo `checkedIn` (API) ou `check_in_em` (banco).
O status do evento é `rascunho`, `publicado` ou `cancelado`, com as transições `rascunho → publicado → cancelado` e nenhuma volta.

## 5. Regras (do brief)

- **R01.** Evento tem nome, data e hora de início, local, lotação (inteiro ≥ 1) e preço (reais, > 0). A data de início precisa estar no futuro ao criar e ao editar.
- **R02.** Todo evento nasce rascunho. Só evento publicado e não cancelado aparece na vitrine e na listagem da API e aceita compras.
- **R03.** A lotação nunca fica menor que as vagas ocupadas. Mudança de preço vale só para compras posteriores.
- **R04.** Cada evento tem uma página de gestão com URL própria (editar, publicar, cancelar, check-in, painel).
- **R05.** Vagas ocupadas = pendentes + confirmados. Vagas disponíveis = lotação − ocupadas; em evento cancelado, 0.
- **R06.** Cada compra é de 1 ingresso, pela vitrine (participante) ou pela API (parceiro). Nasce pendente, já ocupa vaga e é respondida sem esperar o gateway.
- **R07.** Sem vaga, a compra é recusada (vitrine: `Ingressos esgotados`; API: `sold_out`). As vagas ocupadas nunca passam da lotação, nem com compras simultâneas.
- **R08.** Gateway aprova → confirmado. Gateway recusa → recusado, e a vaga é liberada.
- **R09.** Cada ingresso tem código único. Em "Meus ingressos" aparecem o evento, o status e o código.
- **R10.** O check-in segue esta ordem; a primeira situação verdadeira define a mensagem: código inexistente ou de outro evento → `Ingresso inválido para este evento`; evento cancelado → `Evento cancelado`; ingresso não confirmado → `Ingresso não confirmado`; já usado → `Ingresso já utilizado`; senão → `Entrada liberada`.
- **R11.** Cancelar evento publicado é irreversível: sai da vitrine e da API, não vende, não edita, não republica. Em até 10 s, confirmados → estornados e pendentes → cancelados. Resposta do gateway que chegue depois não muda status.
- **R12.** O painel conta vitrine + API: Confirmados (inclui os que fizeram check-in), Pendentes, Check-ins (confirmados com check-in), Vagas disponíveis (R05), Receita (soma do preço pago pelos confirmados) e Estornados.
- **R13.** Cada organizador só vê e opera os próprios eventos, inclusive pela URL direta. Participante e visitante não acessam a área de organizador.

## 6. Features

Convenção: cada critério tem ID, entrada, ação e resultado exato, e termina com as regras que cobre. "Contagem inalterada" significa que o `count(*)` da tabela citada, consultado antes e depois, é igual.

### F01 — Harness, seed, contas e acesso (W1)

**Objetivo:** ambiente que sobe, derruba e roda gates sem depender de ninguém, com contas, sessão e a barreira da área de organizador. Avaliável sozinha.

**Provê:**
- `scripts/up.sh`, `scripts/down.sh` e `scripts/gates.sh`; Docker Compose (projeto `$CATRACA_PROJETO`, porta `$CATRACA_PORTA`) e gates no projeto `${CATRACA_PROJETO}-gates`, com banco próprio e descartável.
- Migrações versionadas, a seed idempotente (A, B, participante) e o mecanismo de teste (unitário + HTTP contra o banco dos gates).
- Tabela `usuarios` (papel `organizador`/`participante`), sessão por cookie, `requireParticipante`, `requireOrganizador` e o layout HTML base.
- Páginas provisórias, já com as barreiras de acesso: `/` (pública), `/meus-ingressos` (só participante) e `/organizador/eventos` (só organizador). A F02 substitui `/` e `/organizador/eventos`; a F03 substitui `/meus-ingressos`.
- Logger que nunca registra corpo de requisição.

**Consome:** —

**Critérios de aceite**
- **F01-AC01** — Clone limpo, sem `.env`: `./scripts/up.sh` termina com exit 0, sem nenhum outro passo, e logo depois `curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/` imprime `200`. _Regras: —_
- **F01-AC02** — Depois do `up.sh`, `POST /entrar` com cada credencial da seed responde 303 e a página seguinte mostra `Olá, {nome}`. Rodar a seed de novo (`./scripts/up.sh` outra vez) termina com exit 0, e `select count(*) from usuarios where email in (<3 e-mails da seed>)` continua `3`. _Regras: —_
- **F01-AC03** — `./scripts/down.sh` termina com exit 0. Depois disso, `docker ps -q --filter label=com.docker.compose.project=catraca` não imprime nada e `curl -s http://localhost:3000/` falha com exit 7 (conexão recusada). O volume do banco continua existindo. _Regras: —_
- **F01-AC04** — Um participante criado antes de `down.sh` continua entrando (303) depois de `up.sh`, o que prova que os dados foram preservados. O `up.sh` termina com exit 0, sem erro de seed, e as três credenciais da seed continuam entrando (303). _Regras: —_
- **F01-AC05** — `./scripts/gates.sh` roda checagem de tipos (`tsc --noEmit`), lint e a suíte de testes, imprime a quantidade de testes executados (> 0) e termina com exit 0 na main. Com um teste propositalmente falhando, termina com exit ≠ 0. _Regras: —_
- **F01-AC06** — Com o produto no ar, `gates.sh` termina com exit 0, a contagem de `usuarios` do banco do produto fica inalterada e `GET /` responde 200 durante e depois. Ao final, `docker ps -aq --filter label=com.docker.compose.project=catraca-gates` não imprime nada. Com o produto fora do ar, `gates.sh` também termina com exit 0, não deixa container e o produto continua fora do ar. _Regras: —_
- **F01-AC07** — O produto sobe sem `.env` e sem nenhuma chave de pagamento: `docker compose -p catraca config` não contém variável de chave de pagamento, e `up.sh` num clone sem `.env` termina com exit 0. _Regras: —_
- **F01-AC08** — `POST /cadastro` com nome, e-mail novo e senha responde 303 e cria um usuário com papel `participante`. Com um e-mail já existente, responde 422 com o texto `E-mail já cadastrado`. Com algum campo vazio, responde 422 com `Preencha nome, e-mail e senha`. Não existe forma de criar organizador pela interface. _Regras: R13_
- **F01-AC09** — `POST /entrar` com senha errada responde 401 com `E-mail ou senha inválidos`. Depois de `POST /sair`, `GET /meus-ingressos` responde 303 com `Location: /entrar`. A coluna de senha guarda um hash (`$argon2` ou `$2`), nunca a senha. _Regras: —_
- **F01-AC10** — `GET /organizador/eventos`: visitante recebe 303 com `Location: /entrar`; participante recebe 403 com `Acesso restrito a organizadores`; organizador A recebe 200. _Regras: R13_
- **F01-AC11** — `AGENTS.md` na raiz lista os três comandos, as regras do projeto e o mapa de artefatos; `CLAUDE.md` contém só `@AGENTS.md`. _Regras: —_
- **F01-AC12** — Com o produto no ar no padrão (`catraca`, porta 3000), um segundo worktree com `CATRACA_PORTA=3101` e `CATRACA_PROJETO=catraca-wt2` sobe com exit 0 e responde 200 na porta 3101. `gates.sh` rodado ao mesmo tempo nos dois worktrees termina com exit 0 nos dois. `down.sh` no segundo deixa a porta 3101 recusando conexão e a 3000 respondendo 200, com a contagem de `usuarios` do primeiro inalterada. _Regras: —_

### F02 — Eventos, vitrine e página de gestão (W2)

**Objetivo:** organizador cria, edita e publica os próprios eventos numa página de gestão; o público vê a vitrine.

**Provê:**
- Tabela `eventos` (status `rascunho`/`publicado`/`cancelado`, `preco_centavos`, `lotacao`, `organizador_id`) e `buscarEventoDoOrganizador`, que devolve "não encontrado" para inexistente, alheio ou ID estranho.
- `comEventoTravado(eventoId, fn)`: transação que trava a linha do evento antes de qualquer outra.
- `vagasOcupadas(db, eventoId)`, que devolve 0 até a F03 implementar o corpo de verdade; a edição a usa para R03.
- Vitrine (`GET /`, `GET /eventos/{id}`), lista do organizador e página de gestão `/organizador/eventos/{id}`, onde F05 e F06 acrescentam seções.
- `eventoVendavel(evento)`, verdadeiro só para publicado e não cancelado.
- Tradução de URLs malformadas (`%ZZ`) para um ID inexistente, para que ninguém receba 400 do framework.

**Consome:** F01 (sessão, `requireOrganizador`, layout, migrações, gates).

**Critérios de aceite**
- **F02-AC01** — Organizador A envia o formulário de novo evento (nome, data no mês seguinte, local, lotação 2, preço `100,00`): resposta 303 para `/organizador/eventos/{id}`, com id começando por `evt_`. A página mostra nome, data, local, `Lotação: 2`, `Preço: R$ 100,00` e `Status: Rascunho`. _Regras: R01, R02, R04_
- **F02-AC02** — Criar com a data de ontem, e editar um evento existente para a data de ontem, responde 422 com `Data de início deve estar no futuro`. A contagem de `eventos` fica inalterada e o evento editado mantém a data anterior. _Regras: R01_
- **F02-AC03** — Lotação `0`, `1,5` ou vazia responde 422 com `Lotação deve ser um número inteiro maior ou igual a 1`. Preço `0`, `-1` ou vazio responde 422 com `Preço deve ser maior que zero`. Nome ou local vazio responde 422 com `Preencha todos os campos`. O preço aceita `100`, `100,00` e `100.00`. _Regras: R01_
- **F02-AC04** — Evento em rascunho: o HTML de `GET /` (deslogado) não contém o nome dele, e `GET /eventos/{id}` responde 404 com `Evento não encontrado`. Depois de `POST .../publicar`, `GET /` contém o nome e `R$ 100,00`. _Regras: R02_
- **F02-AC05** — `POST /organizador/eventos/{id}/publicar` num rascunho responde 303, e a página de gestão passa a mostrar `Status: Publicado`. _Regras: R02, R04_
- **F02-AC06** — A edição de lotação roda dentro de `comEventoTravado` e compara com `vagasOcupadas`. Num teste com `vagasOcupadas` simulado devolvendo 2, reduzir a lotação para 1 responde 422 com `Lotação não pode ser menor que as vagas ocupadas` e a lotação não muda; para 2 ou 3, responde 303 e salva. Mudar o preço para `150,00` responde 303 e a página mostra `Preço: R$ 150,00`. _Regras: R03_
- **F02-AC07** — A página de gestão de um evento próprio fica em `/organizador/eventos/{id}`, responde 200 e tem o formulário de edição e o botão Publicar (se for rascunho). _Regras: R04_
- **F02-AC08** — Com eventos de A e de B no banco, a lista `/organizador/eventos` de A mostra só os eventos de A, e a de B, só os de B. _Regras: R13_
- **F02-AC09** — Logado como B, `GET /organizador/eventos/{idDeA}` responde 404, e o HTML contém `Evento não encontrado` e não contém nome, local, lotação nem preço do evento de A. `POST` de edição e de publicação de B no evento de A responde 404 e o evento não muda. A mesma resposta 404 sai para um id inexistente e para ids estranhos (`123`, `abc'--`, `%20`, `..%2F..`, 300 caracteres, `%ZZ`); nunca 500. _Regras: R13_
- **F02-AC10** — A página de gestão de um evento de A: participante recebe 403 com `Acesso restrito a organizadores` e visitante recebe 303 para `/entrar`, sem o nome do evento no corpo. _Regras: R13_
- **F02-AC11** — A vitrine lista só eventos com `eventoVendavel` verdadeiro, mostrando nome, data (`dd/mm/aaaa HH:mm`), local e preço, com link para `/eventos/{id}`. Um evento com status `cancelado` inserido por fixture não aparece, e `/eventos/{id}` dele responde 404. _Regras: R02, R11_

### F03 — Compra, gateway simulado e Meus ingressos (W3)

**Objetivo:** participante compra na vitrine sem estourar a lotação; o gateway simulado responde de forma assíncrona e persistida; o participante acompanha os próprios ingressos.

**Provê:**
- Tabelas `ingressos` (`status`, `codigo` único, `preco_centavos`, `cartao_final`, `canal` `vitrine`/`api`, `comprador_id`/`comprador_email`, `check_in_em`) e `respostas_gateway` (`aprovado`, `responder_em`, `processada_em`).
- Serviço `comprarIngresso`, sempre sob `comEventoTravado`, que devolve o ingresso ou `sold_out`/`evento_indisponivel`/`cartao_invalido`.
- Corpo real de `vagasOcupadas` e a função `vagasDisponiveis` (R05).
- Gateway simulado, worker de respostas e `aplicarRespostaGateway`, que trava o evento e só altera ingresso `pending`.
- Gerador de código e a página `/meus-ingressos` (substitui a provisória).

**Consome:** F01 (sessão, `requireParticipante`, gates), F02 (`eventos`, `comEventoTravado`, `eventoVendavel`, `vagasOcupadas`, página `/eventos/{id}`).

**Critérios de aceite**
- **F03-AC01** — Participante faz `POST /eventos/{id}/comprar` com `4000000000000003`: a resposta 303 para `/meus-ingressos` chega em menos de 1.000 ms, e a página lista o ingresso como `pendente`. _Regras: R06_
- **F03-AC02** — Compra com `4000000000000001`: em até 5 s depois da compra, `/meus-ingressos` mostra `confirmado`. _Regras: R08_
- **F03-AC03** — `4000000000000002` e `4000000000000009` ficam `recusado` em até 5 s. `4000000000000004` está `pendente` aos 30 s e `recusado` aos 45 s. `4000000000000003` está `pendente` aos 30 s e `confirmado` aos 45 s. _Regras: R08_
- **F03-AC04** — No modo padrão, sem variável de teste, 10.000 sorteios de atraso ficam em [2000, 4000] ms para os finais 0001, 0002 e outros, e em [31000, 38000] ms para 0003 e 0004 (teste unitário nos gates). _Regras: R08_
- **F03-AC05** — Evento com lotação 1 e compra com `4000000000000004`: enquanto o ingresso está pendente, `/eventos/{id}` mostra `Ingressos esgotados`. Depois da recusa (≤ 45 s), o formulário de compra volta a aparecer e uma nova compra é aceita. _Regras: R05, R06, R08_
- **F03-AC06** — Com 0 vagas disponíveis, `/eventos/{id}` mostra `Ingressos esgotados` no lugar do formulário, e o item do evento em `GET /` também mostra `Ingressos esgotados`. `POST /eventos/{id}/comprar` responde 409 com `Ingressos esgotados`, e a contagem de `ingressos` fica inalterada. _Regras: R07_
- **F03-AC07** — Teste nos gates, em 20 rodadas, cada uma num evento novo com lotação 5: 30 chamadas simultâneas a `comprarIngresso` resultam em exatamente 5 ingressos e 25 `sold_out`, e em nenhum momento as vagas ocupadas passam de 5. _Regras: R05, R07_
- **F03-AC08** — Cartão `123`, 15 dígitos, 17 dígitos ou com letras responde 422 com `Cartão deve ter 16 dígitos`, e a contagem de `ingressos` fica inalterada. _Regras: R06_
- **F03-AC09** — `/meus-ingressos` mostra, para cada ingresso do participante logado, o nome do evento, o rótulo do status e o código. Outro participante não vê esses ingressos. _Regras: R09_
- **F03-AC10** — 100.000 códigos gerados casam com `^[A-HJ-NP-Y2-9]{8}$`, então `ZZZZZZZZ` nunca é gerado, e a coluna `codigo` tem restrição `UNIQUE`. _Regras: R09_
- **F03-AC11** — O ingresso grava `preco_centavos` do evento no momento da compra. Depois que o preço do evento muda, o valor gravado nos ingressos anteriores continua o mesmo. _Regras: R03_
- **F03-AC12** — Depois de compras com `4000000000000001`, `pg_dump` do banco e `docker compose logs` retornam 0 ocorrências de `4000000000000001`; só os 4 últimos dígitos ficam guardados. _Regras: R06_
- **F03-AC13** — `aplicarRespostaGateway` trava o evento antes do ingresso e só altera ingresso `pending`. Aplicada a um ingresso `cancelled`, `refunded` ou `declined`, o status não muda (teste nos gates). _Regras: R08, R11_
- **F03-AC14** — `POST /eventos/{id}/comprar`: visitante recebe 303 para `/entrar`; organizador recebe 403 com `Acesso restrito a participantes`; evento em rascunho ou inexistente responde 404 com `Evento não encontrado`. _Regras: R02, R06_
- **F03-AC15** — Teste nos gates, em 20 rodadas: compras e respostas do gateway simultâneas no mesmo evento terminam sem erro `40P01` (deadlock) e sem resposta 500. _Regras: R07, R08_
- **F03-AC16** — No modo padrão, sem `.env` e sem chave de pagamento, uma compra na vitrine com `4000000000000001` fica `confirmado` em até 5 s. _Regras: R06, R08_
- **F03-AC17** — Uma compra com `4000000000000003` e outra com `4000000000000001`, seguidas imediatamente de `docker compose restart app`: depois que o app volta, a de `0001` fica `confirmed` e a de `0003` fica `confirmed` até 45 s depois da compra. Nenhuma fica presa em `pending`, e `respostas_gateway` das duas tem `processada_em` preenchido. _Regras: R08_

### F04 — API de parceiros (W4, paralela a F05)

**Objetivo:** contrato fixo do brief, com a ordem de erros exata e sem respostas padrão do framework.

**Provê:** `GET /api/partner/events`, `POST /api/partner/events/{eventId}/purchases`, `GET /api/partner/tickets/{ticketId}`, o middleware de chave e o tratamento de erros da API (sem 400, 415 ou 500).

**Consome:** F02 (`eventos`, `eventoVendavel`, `listarEventosVendaveis`), F03 (`comprarIngresso`, `vagasDisponiveis`, `buscarIngresso`, gateway).

**Critérios de aceite**
- **F04-AC01** — `GET /api/partner/events` com a chave responde 200 com um array em que cada item tem exatamente `id`, `name`, `startsAt` (ISO 8601 com `-03:00`), `priceCents` (inteiro) e `availableSeats` (inteiro, R05). Só entram eventos publicados e não cancelados. _Regras: R02, R05_
- **F04-AC02** — Nas três rotas, sem `X-Api-Key` ou com `X-Api-Key: errada`, a resposta é 401 com `{"error":"unauthorized"}`. A chave é decidida antes do corpo: sem chave, com corpo `{` e evento inexistente, a resposta continua 401. _Regras: —_
- **F04-AC03** — Compra válida num evento com vaga, com `4000000000000003`, responde 202 em menos de 1.000 ms com exatamente `{"ticketId":"tkt_…","code":"<8 chars>","status":"pending"}`. _Regras: R06_
- **F04-AC04** — Com a chave, todos estes casos respondem 422 com `{"error":"invalid_request"}`, mesmo em evento inexistente, e nunca 400 ou 415: corpo ausente, `{`, `Content-Type: text/plain`, `[]`, `null`, sem `buyerEmail`, `buyerEmail` igual a `x`, sem `cardNumber`, `cardNumber` igual a `"123"`, com 17 dígitos, com letras ou numérico (sem aspas). _Regras: R06_
- **F04-AC05** — Com corpo válido, evento inexistente, em rascunho ou com status `cancelado` responde 404 com `{"error":"event_not_available"}`. IDs estranhos (`123`, `abc'--`, `%20`, `..%2F..`, 300 caracteres, `%ZZ`) também respondem 404, nunca 500. _Regras: R02, R11_
- **F04-AC06** — Corpo válido em evento publicado com 0 vagas responde 409 com `{"error":"sold_out"}`, e a contagem de `ingressos` fica inalterada. _Regras: R07_
- **F04-AC07** — `GET /api/partner/tickets/{id}` responde 200 com exatamente `ticketId`, `code`, `eventId`, `status` (`pending`/`confirmed`/`declined`/`cancelled`/`refunded`) e `checkedIn` (booleano). _Regras: R08, R09_
- **F04-AC08** — Ingresso inexistente e IDs estranhos (os mesmos de F04-AC05) respondem 404 com `{"error":"ticket_not_found"}`, nunca 500. _Regras: —_
- **F04-AC09** — Comando do passo 15 do brief (30 `curl` em paralelo) num evento novo com lotação 5: a saída é exatamente `5 202` e `25 409`, repetida em 10 eventos novos. _Regras: R07_
- **F04-AC10** — Depois de compras pela API com `4000000000000001`, `pg_dump` e `docker compose logs` retornam 0 ocorrências de `4000000000000001`. _Regras: R06_
- **F04-AC11** — Compra pela API com `buyerEmail` igual a `participante@example.com` não aparece em `/meus-ingressos` desse participante. _Regras: R09_

### F05 — Cancelamento de evento (W4, paralela a F04)

**Objetivo:** cancelamento irreversível, que vence respostas atrasadas do gateway e funciona a partir de página aberta antes das últimas compras.

**Provê:** `POST /organizador/eventos/{id}/cancelar`, o serviço `cancelarEvento` (transição `publicado → cancelado` com ingressos `confirmed → refunded` e `pending → cancelled` na mesma transação) e o bloqueio de edição e publicação de evento cancelado.

**Consome:** F02 (página de gestão, `comEventoTravado`, `eventos`), F03 (`ingressos`, `aplicarRespostaGateway`, gateway).

**Critérios de aceite**
- **F05-AC01** — `POST .../cancelar` num evento publicado de A responde 303. A página de gestão mostra `Status: Cancelado`, `GET /` não contém o nome do evento e `/eventos/{id}` responde 404. _Regras: R02, R11_
- **F05-AC02** — Em até 10 s depois do cancelamento, todo ingresso `confirmed` do evento fica `refunded` e todo `pending` fica `cancelled`. Ingressos `declined` não mudam. _Regras: R11_
- **F05-AC03** — Ingressos com `4000000000000003` e `4000000000000004` pendentes no cancelamento continuam `cancelled` 45 s depois da compra. _Regras: R11_
- **F05-AC04** — Evento cancelado: a página de gestão não tem formulário de edição nem botões Publicar e Cancelar. `POST` de edição responde 409 com `Evento cancelado não pode ser editado` e os dados não mudam; `.../publicar` responde 409 com `Evento cancelado não pode ser publicado`; `.../cancelar` responde 409 com `Evento já cancelado`. _Regras: R11_
- **F05-AC05** — Depois do cancelamento, `POST /eventos/{id}/comprar` responde 404 com `Evento não encontrado`, e `vagasDisponiveis` do evento é 0. _Regras: R05, R11_
- **F05-AC06** — Com a página de gestão aberta **antes** de 2 compras novas, o formulário Cancelar enviado dessa página já carregada cancela o evento (303 e `Status: Cancelado`), e as 2 compras novas também mudam de status (`refunded` ou `cancelled`). _Regras: R11_
- **F05-AC07** — Evento em rascunho não mostra o botão Cancelar, e `.../cancelar` responde 409 com `Só evento publicado pode ser cancelado`. _Regras: R11_
- **F05-AC08** — Teste nos gates, em 20 rodadas: um cancelamento simultâneo a 30 compras e a respostas do gateway termina sem `40P01` e sem 500. Ao final, o evento não tem nenhum ingresso `pending` nem `confirmed`. _Regras: R07, R11_
- **F05-AC09** — B faz `POST .../cancelar` no evento de A: a resposta é 404 com `Evento não encontrado`, e o evento continua publicado. _Regras: R13_

### F06 — Check-in e painel (W5)

**Objetivo:** check-in na ordem exata de R10 e painel que bate com o estado dos ingressos dos dois canais.

**Provê:** o serviço `fazerCheckin`, o cálculo `calcularPainel`, o formulário `POST /organizador/eventos/{id}/checkin` e o painel na página de gestão.

**Consome:** F02 (página de gestão, `eventoDoOrganizadorOu404`, `comEventoTravado`), F03 (`ingressos`, `preco_centavos`, `buscarIngressoPorCodigo`), F04 (ingressos do canal `api` e `checkedIn` na consulta), F05 (`cancelarEvento`, status `cancelado`, `refunded`, `cancelled`).

**Critérios de aceite**
- **F06-AC01** — Check-in de `ZZZZZZZZ`, ou do código de um ingresso de outro evento, mostra `Ingresso inválido para este evento`. _Regras: R10_
- **F06-AC02** — Em evento cancelado, o campo de check-in continua disponível, e o código de um ingresso desse evento (`refunded` ou `cancelled`) mostra `Evento cancelado`. _Regras: R10, R11_
- **F06-AC03** — Código de ingresso `pending` ou `declined` mostra `Ingresso não confirmado`. _Regras: R10_
- **F06-AC04** — Código de ingresso confirmado que já fez check-in mostra `Ingresso já utilizado`. _Regras: R10_
- **F06-AC05** — Código de ingresso confirmado sem check-in mostra `Entrada liberada`, e `GET /api/partner/tickets/{id}` passa a responder `"checkedIn":true`. Nenhuma outra mensagem altera o ingresso. _Regras: R10_
- **F06-AC06** — Precedência: em evento cancelado, código de outro evento mostra `Ingresso inválido para este evento`. O código é comparado sem espaços nas pontas e em maiúsculas (` k7q2m9xa ` vale `K7Q2M9XA`). _Regras: R10_
- **F06-AC07** — O painel mostra exatamente os rótulos `Confirmados`, `Pendentes`, `Check-ins`, `Vagas disponíveis`, `Receita` (formato `R$ 1.234,56`) e `Estornados`, com valores iguais aos de uma consulta SQL direta das definições de R12. _Regras: R12_
- **F06-AC08** — A receita é a soma de `preco_centavos` dos ingressos `confirmed`. Com 2 confirmados a R$ 100,00, 1 confirmado a R$ 150,00 e ingressos `declined`, `pending` e `refunded` no evento, o painel mostra `Receita R$ 350,00`. _Regras: R03, R12_
- **F06-AC09** — Confirmados, Pendentes e Receita somam ingressos dos canais `vitrine` e `api`. _Regras: R12_
- **F06-AC10** — B faz `POST .../checkin` no evento de A: a resposta é 404 com `Evento não encontrado`, sem dados do evento, e nenhum ingresso muda. _Regras: R13_
- **F06-AC11** — Em 20 rodadas, cada uma com um ingresso confirmado novo, 20 check-ins simultâneos do mesmo código resultam em exatamente 1 `Entrada liberada` e 19 `Ingresso já utilizado`. _Regras: R10_

## 7. Grafo de dependências e waves

```mermaid
graph LR
  F01[F01 Harness, seed, contas e acesso]
  F02[F02 Eventos, vitrine e gestão]
  F03[F03 Compra, gateway e Meus ingressos]
  F04[F04 API de parceiros]
  F05[F05 Cancelamento]
  F06[F06 Check-in e painel]
  F01 --> F02
  F01 --> F03
  F02 --> F03
  F02 --> F04
  F03 --> F04
  F02 --> F05
  F03 --> F05
  F02 --> F06
  F03 --> F06
  F04 --> F06
  F05 --> F06
```

| Wave | Features | Execução | Depende de |
|---|---|---|---|
| W1 | F01 | sequencial | — |
| W2 | F02 | sequencial | F01 |
| W3 | F03 | sequencial | F01, F02 |
| W4 | F04, F05 | **paralela** (worktrees com `CATRACA_PORTA`/`CATRACA_PROJETO` próprios, PRs) | F02, F03 |
| W5 | F06 | sequencial | F02, F03, F04, F05 |

Uma feature pode usar interfaces de qualquer ancestral no grafo (por exemplo, F06 usa o layout da F01). As arestas registram só as dependências diretas de comportamento.

## 8. Critérios cross-feature

Cada aresta `A --> B` tem pelo menos um critério `X-A-B-NN`, que prova que o que A provê chega e funciona em B. O critério fica no contrato da feature que consome (B).

- **X-F01-F02-01** — Com as contas da seed: A cria um evento, que aparece na lista de A e não aparece na lista de B. _Regras: R13_
- **X-F01-F02-02** — Com o participante da seed e deslogado, a URL da página de gestão de um evento de A responde 403 (`Acesso restrito a organizadores`) e 303 para `/entrar`, respectivamente, sem o nome do evento no corpo. _Regras: R13_
- **X-F01-F03-01** — Uma conta criada em `/cadastro` compra na vitrine e vê o ingresso em `/meus-ingressos` com evento, status e código. Depois de `POST /sair`, `/meus-ingressos` responde 303 para `/entrar`. _Regras: R06, R09_
- **X-F01-F03-02** — `gates.sh` executa os testes de concorrência da F03 (F03-AC07, F03-AC15) no banco do projeto `catraca-gates`, com o produto no ar, e as contagens de `eventos` e `ingressos` do banco do produto ficam inalteradas. _Regras: R07_
- **X-F02-F03-01** — Evento publicado pela página de gestão aceita compra na vitrine (303 e ingresso `pendente`). O mesmo evento em rascunho responde 404 com `Evento não encontrado`. _Regras: R02, R06_
- **X-F02-F03-02** — Evento com lotação 2 e 2 ingressos (1 `confirmed` e 1 `pending`): reduzir a lotação para 1 responde 422 com `Lotação não pode ser menor que as vagas ocupadas`. Aumentar para 3 responde 303, e a vitrine volta a mostrar o formulário de compra. _Regras: R03, R05_
- **X-F02-F03-03** — Uma compra a R$ 100,00, depois a troca do preço para R$ 150,00 na página de gestão, depois outra compra: os ingressos gravam 10000 e 15000 em `preco_centavos`, respectivamente. _Regras: R03_
- **X-F02-F03-04** — Em 20 rodadas, edições de lotação (para 3 e para 5) simultâneas a 30 compras num evento com lotação 5 nunca deixam as vagas ocupadas acima da lotação final e não produzem `40P01`. _Regras: R03, R07_
- **X-F02-F04-01** — Evento criado pela página de gestão em rascunho não está em `GET /api/partner/events`. Depois de publicado com lotação 2 e preço `100,00`, aparece com `"priceCents":10000` e `"availableSeats":2`. Depois de editar o preço para `150,00`, aparece com `"priceCents":15000`. _Regras: R02, R03_
- **X-F02-F04-02** — `POST /api/partner/events/{id}/purchases` com corpo válido num evento em rascunho responde 404 com `{"error":"event_not_available"}`. _Regras: R02_
- **X-F03-F04-01** — Evento com lotação 2, 1 compra na vitrine e 1 pela API (`4000000000000004`): a listagem mostra `"availableSeats":0`, a vitrine mostra `Ingressos esgotados` e uma compra pela API responde 409 com `{"error":"sold_out"}`. _Regras: R05, R06, R07_
- **X-F03-F04-02** — Compra pela API com `4000000000000004`: `GET /api/partner/tickets/{id}` mostra `pending` aos 30 s e `declined` aos 45 s, e `availableSeats` volta a 1. _Regras: R08_
- **X-F03-F04-03** — `GET /api/partner/tickets/{id}` de um ingresso comprado na vitrine responde 200 com o mesmo `code` exibido em `/meus-ingressos` e o `status` correspondente ao rótulo. _Regras: R09_
- **X-F03-F04-04** — Num evento com lotação 5, 15 compras pela vitrine e 15 pela API, simultâneas, resultam em exatamente 5 ingressos ocupando vaga. _Regras: R07_
- **X-F02-F05-01** — Cancelar pela página de gestão tira o evento da vitrine, e a mesma página passa a mostrar `Status: Cancelado`, sem formulário de edição. _Regras: R04, R11_
- **X-F03-F05-01** — Com um ingresso confirmado (`0001`) e um pendente (`0003`) da vitrine, depois do cancelamento `/meus-ingressos` mostra `estornado` e `cancelado` em até 10 s, e ainda `estornado` e `cancelado` 45 s depois da compra pendente. _Regras: R11_
- **X-F03-F05-02** — Em 20 rodadas, uma resposta **de aprovação** do gateway simultânea ao cancelamento, para um ingresso pendente, termina sempre com o ingresso em `refunded` ou `cancelled` (nunca `confirmed` nem `pending`). _Regras: R08, R11_
- **X-F04-F05-01** — (não é aresta do grafo; F04 e F05 são paralelas e se encontram em W5, coberto no contrato da F06) Depois de um cancelamento real pela página de gestão, o evento some de `GET /api/partner/events`, a compra pela API responde 404 com `{"error":"event_not_available"}` e `GET /api/partner/tickets/{id}` mostra `refunded` ou `cancelled`. _Regras: R11_
- **X-F02-F06-01** — O formulário de check-in e o painel estão na página de gestão do evento. O código de um ingresso de um evento de B, informado no check-in de um evento de A, mostra `Ingresso inválido para este evento`. _Regras: R04, R10_
- **X-F02-F06-02** — Logado como B, a página de gestão de um evento de A responde 404, sem nenhum número do painel no corpo. _Regras: R13_
- **X-F03-F06-01** — Cenário do passo 9 (C1 vitrine a R$ 100,00, T2 recusado, T3 a R$ 100,00, preço → R$ 150,00, lotação → 3, T4 a R$ 150,00): o painel mostra `Confirmados 3`, `Pendentes 0`, `Check-ins 0`, `Vagas disponíveis 0`, `Receita R$ 350,00` e `Estornados 0`. _Regras: R03, R05, R12_
- **X-F03-F06-02** — O código exibido em `/meus-ingressos` para um ingresso confirmado dá `Entrada liberada` no check-in; o de um ingresso recusado dá `Ingresso não confirmado`. _Regras: R09, R10_
- **X-F04-F06-01** — O `code` devolvido pela compra na API dá `Entrada liberada` no check-in depois de confirmado, e `GET /api/partner/tickets/{id}` passa a mostrar `"checkedIn":true`. _Regras: R10_
- **X-F04-F06-02** — Depois da rajada do passo 15 (30 compras pela API, lotação 5, R$ 10,00), em até 10 s o painel mostra `Confirmados 5`, `Pendentes 0`, `Vagas disponíveis 0` e `Receita R$ 50,00`. _Regras: R07, R12_
- **X-F05-F06-01** — Cenário do passo 12–14: no check-in do evento cancelado, C6 dá `Evento cancelado`, e o painel mostra `Confirmados 0`, `Pendentes 0`, `Check-ins 0`, `Vagas disponíveis 0`, `Receita R$ 0,00` e `Estornados 1`. _Regras: R10, R11, R12_
- **X-F05-F06-02** — Ingresso confirmado com check-in feito e depois evento cancelado: o painel mostra `Check-ins 0` e `Estornados 1`. _Regras: R11, R12_

## 9. Rastreabilidade: regra → critérios

| Regra | Critérios |
|---|---|
| R01 | F02-AC01, F02-AC02, F02-AC03 |
| R02 | F02-AC01, F02-AC04, F02-AC05, F02-AC11, F03-AC14, F04-AC01, F04-AC05, F05-AC01, X-F02-F03-01, X-F02-F04-01, X-F02-F04-02 |
| R03 | F02-AC06, F03-AC11, F06-AC08, X-F02-F03-02, X-F02-F03-03, X-F02-F03-04, X-F02-F04-01, X-F03-F06-01 |
| R04 | F02-AC01, F02-AC05, F02-AC07, X-F02-F05-01, X-F02-F06-01 |
| R05 | F03-AC05, F03-AC07, F04-AC01, F05-AC05, X-F02-F03-02, X-F03-F04-01, X-F03-F06-01 |
| R06 | F03-AC01, F03-AC05, F03-AC08, F03-AC12, F03-AC14, F03-AC16, F04-AC03, F04-AC04, F04-AC10, X-F01-F03-01, X-F02-F03-01, X-F03-F04-01 |
| R07 | F03-AC06, F03-AC07, F03-AC15, F04-AC06, F04-AC09, F05-AC08, X-F01-F03-02, X-F02-F03-04, X-F03-F04-01, X-F03-F04-04, X-F04-F06-02 |
| R08 | F03-AC02, F03-AC03, F03-AC04, F03-AC05, F03-AC13, F03-AC15, F03-AC16, F03-AC17, F04-AC07, X-F03-F04-02, X-F03-F05-02 |
| R09 | F03-AC09, F03-AC10, F04-AC07, F04-AC11, X-F01-F03-01, X-F03-F04-03, X-F03-F06-02 |
| R10 | F06-AC01, F06-AC02, F06-AC03, F06-AC04, F06-AC05, F06-AC06, F06-AC11, X-F02-F06-01, X-F03-F06-02, X-F04-F06-01, X-F05-F06-01 |
| R11 | F02-AC11, F03-AC13, F04-AC05, F05-AC01, F05-AC02, F05-AC03, F05-AC04, F05-AC05, F05-AC06, F05-AC07, F05-AC08, F06-AC02, X-F02-F05-01, X-F03-F05-01, X-F03-F05-02, X-F04-F05-01, X-F05-F06-01, X-F05-F06-02 |
| R12 | F06-AC07, F06-AC08, F06-AC09, X-F03-F06-01, X-F04-F06-02, X-F05-F06-01, X-F05-F06-02 |
| R13 | F01-AC08, F01-AC10, F02-AC08, F02-AC09, F02-AC10, F05-AC09, F06-AC10, X-F01-F02-01, X-F01-F02-02, X-F02-F06-02 |

## 10. Fluxo do avaliador → critérios

| Passo | O que verifica | Critérios |
|---|---|---|
| 1 | clone limpo + subida com seed | F01-AC01, F01-AC02, F01-AC07 |
| 2 | rascunho fora da vitrine e da API | F02-AC01, F02-AC04, X-F02-F04-01 |
| 3 | data no passado rejeitada | F02-AC02 |
| 4 | publicado aparece com `availableSeats` 2 e `priceCents` 10000 | F02-AC05, F04-AC01, X-F02-F04-01 |
| 5 | cadastro, compra na vitrine, pendente → confirmado em ≤ 5 s | F01-AC08, X-F01-F03-01, F03-AC01, F03-AC02, F03-AC09, F03-AC16 |
| 6 | compra pela API 202 pending, `availableSeats` 0 | F04-AC03, X-F03-F04-01 |
| 7 | 409 sold_out e `Ingressos esgotados` na vitrine | F03-AC06, F04-AC06, X-F03-F04-01 |
| 8 | T2 declined aos 45 s, vaga volta, T3 confirmed em ≤ 5 s | F03-AC03, F04-AC07, X-F03-F04-02 |
| 9 | lotação abaixo das ocupadas rejeitada, preço novo, painel | X-F02-F03-02, X-F02-F03-03, X-F03-F06-01, F06-AC08 |
| 10 | quatro mensagens de check-in e Check-ins 1 | F06-AC01, F06-AC03, F06-AC04, F06-AC05, X-F03-F06-02, X-F04-F06-01, F02-AC07 |
| 11 | isolamento entre organizadores, participante e visitante; C3 inválido em E1 | X-F01-F02-01, X-F01-F02-02, F02-AC08, F02-AC09, F02-AC10, X-F02-F04-01, X-F02-F06-01, X-F02-F06-02 |
| 12 | cancelar E3 com a página aberta antes das compras | F05-AC06, F05-AC01 |
| 13 | E3 sai da vitrine e da API, 404, refunded/cancelled em ≤ 10 s, sem edição | F05-AC01, F05-AC02, F05-AC04, F04-AC05, X-F03-F05-01, X-F04-F05-01 |
| 14 | T5 continua cancelled; `Evento cancelado`; painel de E3 | F05-AC03, F06-AC02, X-F05-F06-01 |
| 15 | rajada 30 → 5×202 e 25×409, duas vezes; painel | F04-AC09, F03-AC07, X-F04-F06-02 |
| 16 | 401, 422 e 404 da API | F04-AC02, F04-AC04, F04-AC08 |
| 17 | gates, derrubar, subir de novo | F01-AC05, F01-AC06, F01-AC03, F01-AC04 |

O passo 18 (artefatos, relatórios e PRs) é verificado pelo processo descrito no `AGENTS.md`, não por critério de produto.

## 11. Fora de escopo

- Deploy e qualquer ambiente além do local; HTTPS.
- Gateway de pagamento real, e-mail e notificações.
- App mobile e qualidade visual.
- Cadastro de organizador pelo produto.
- Mais de um ingresso por compra, mapa de assentos, cancelamento ou transferência de ingresso pelo participante.
- Atualização em tempo real (recarregar a página basta).
- Despublicar evento (voltar de publicado para rascunho) e excluir evento.
- Recuperação de senha, edição de perfil e paginação de listas.
- Reembolso financeiro de fato: "estornado" é só status.
- Proteção CSRF além do cookie `SameSite=Lax`.

## 12. Apoio aos contratos

Funções de shell usadas pelos contratos. Rode em `bash`, na raiz do repositório, com o produto no ar. Para carregar:

```bash
awk '/^```bash apoio-contratos$/{f=1;next} /^```$/{f=0} f' docs/PRD.md > /tmp/catraca-apoio.sh && . /tmp/catraca-apoio.sh
```

```bash apoio-contratos
export P="${CATRACA_PROJETO:-catraca}"
export WEB="http://localhost:${CATRACA_PORTA:-3000}"
export API="$WEB"
export KEY="chave-parceiro-dev"
export J="/tmp/catraca-$P"; mkdir -p "$J"

# SQL no banco do produto (saída sem cabeçalho)
sql() { docker compose -p "$P" exec -T db psql -U catraca -d catraca -tAc "$1"; }
# texto de <p id="aviso"> de um arquivo HTML
aviso_de() { grep -o '<p id="aviso">[^<]*' "$1" | sed 's/<p id="aviso">//'; }
# curl com a sessão do apelido: como <apelido> <args do curl>
como() { local a="$1"; shift; curl -s -b "$J/$a.jar" -c "$J/$a.jar" "$@"; }
# entrar <apelido> <email> <senha> -> status HTTP (303 = ok)
entrar() { rm -f "$J/$1.jar"; como "$1" -o /dev/null -w '%{http_code}\n' --data-urlencode "email=$2" --data-urlencode "senha=$3" "$WEB/entrar"; }
entrar_seed() { entrar a org.a@example.com catraca-org-a; entrar b org.b@example.com catraca-org-b; entrar p participante@example.com catraca-participante; }
# cadastrar <apelido> <nome> <email> <senha> -> status HTTP; corpo em $J/ultima.html
cadastrar() { rm -f "$J/$1.jar"; como "$1" -o "$J/ultima.html" -w '%{http_code}\n' --data-urlencode "nome=$2" --data-urlencode "email=$3" --data-urlencode "senha=$4" "$WEB/cadastro"; }
# data local (America/Sao_Paulo) daqui a N dias, às 20:00, no formato do campo iniciaEm
data_em_dias() { DIAS="$1" node -e 'const d=new Date(Date.now()+Number(process.env.DIAS)*864e5-3*36e5);console.log(d.toISOString().slice(0,10)+"T20:00")'; }
# form_evento <apelido> <url> <nome> <iniciaEm> <local> <lotacao> <preco> -> "<http> <redirect>|<aviso>"
form_evento() { local r; r=$(como "$1" -o "$J/ultima.html" -w '%{http_code} %{redirect_url}' --data-urlencode "nome=$3" --data-urlencode "iniciaEm=$4" --data-urlencode "local=$5" --data-urlencode "lotacao=$6" --data-urlencode "preco=$7" "$2"); echo "$r|$(aviso_de "$J/ultima.html")"; }
# novo_evento <apelido> <nome> <lotacao> <preco> [dias=30] -> id do evento (ou a linha de erro)
novo_evento() { form_evento "$1" "$WEB/organizador/eventos" "$2" "$(data_em_dias "${5:-30}")" "Bar do Teste" "$3" "$4" | sed -E 's#^303 .*/(evt_[a-z0-9]+)\|.*$#\1#'; }
# editar_evento <apelido> <id> <nome> <lotacao> <preco> [dias=30] -> "<http> <redirect>|<aviso>"
editar_evento() { form_evento "$1" "$WEB/organizador/eventos/$2" "$3" "$(data_em_dias "${6:-30}")" "Bar do Teste" "$4" "$5"; }
# acao <apelido> <id> publicar|cancelar -> "<http>|<aviso>"
acao() { local c; c=$(como "$1" -o "$J/ultima.html" -w '%{http_code}' -d '' "$WEB/organizador/eventos/$2/$3"); echo "$c|$(aviso_de "$J/ultima.html")"; }
publicar() { acao "$1" "$2" publicar; }
cancelar() { acao "$1" "$2" cancelar; }
gestao() { como "$1" "$WEB/organizador/eventos/$2"; }
# campo <apelido> <id> status|lotacao|preco -> "Status: Publicado"
campo() { gestao "$1" "$2" | grep -o "data-campo=\"$3\">[^<]*" | sed 's/.*">//'; }
# painel <apelido> <id> -> "confirmados=3 pendentes=0 checkins=0 vagas=0 receita=R$ 350,00 estornados=0"
painel() { gestao "$1" "$2" | grep -o 'data-painel="[a-z]*">[^<]*' | sed 's/data-painel="//;s/">/=/' | paste -sd' ' -; }
# checkin <apelido> <id> <codigo> -> "<http>|<aviso>"
checkin() { local c; c=$(como "$1" -o "$J/ultima.html" -w '%{http_code}' --data-urlencode "codigo=$3" "$WEB/organizador/eventos/$2/checkin"); echo "$c|$(aviso_de "$J/ultima.html")"; }
# comprar_vitrine <apelido> <id> <cartao> -> "<http> <segundos>|<aviso>"
comprar_vitrine() { local c; c=$(como "$1" -o "$J/ultima.html" -w '%{http_code} %{time_total}' --data-urlencode "numeroCartao=$3" "$WEB/eventos/$2/comprar"); echo "$c|$(aviso_de "$J/ultima.html")"; }
# meus <apelido> -> uma linha "tkt_id|evento|rótulo|código" por ingresso
meus() { como "$1" "$WEB/meus-ingressos" | grep -o '<tr data-ingresso="[^"]*"><td class="evento">[^<]*</td><td class="status">[^<]*</td><td class="codigo">[^<]*</td></tr>' | sed -E 's#<tr data-ingresso="([^"]*)"><td class="evento">([^<]*)</td><td class="status">([^<]*)</td><td class="codigo">([^<]*)</td></tr>#\1|\2|\3|\4#'; }
# ultimo_ingresso <id_evento> -> "tkt_id|codigo|status"
ultimo_ingresso() { sql "select id||'|'||codigo||'|'||status from ingressos where evento_id='$1' order by criado_em desc, id desc limit 1"; }
status_de() { sql "select status from ingressos where id='$1'"; }
# esperar_status <id_ingresso> <status> <segundos> -> "ok" ou "timeout <status atual>"
esperar_status() { local fim=$(( $(date +%s) + $3 )) s; while [ "$(date +%s)" -le "$fim" ]; do s=$(status_de "$1"); [ "$s" = "$2" ] && { echo ok; return 0; }; sleep 0.25; done; echo "timeout $s"; return 1; }
# tempo_status <id_ingresso> -> segundos entre a compra e a última mudança de status
tempo_status() { sql "select round(extract(epoch from atualizado_em - criado_em)::numeric, 2) from ingressos where id='$1'"; }
# API de parceiros
api() { curl -s -H "X-Api-Key: $KEY" "$@"; }
# comprar_api <id_evento> <cartao> [email] -> "<http> <segundos> <corpo>"
comprar_api() { local c; c=$(api -o "$J/api.json" -w '%{http_code} %{time_total}' -X POST -H 'Content-Type: application/json' -d "{\"buyerEmail\":\"${3:-parceiro@example.com}\",\"cardNumber\":\"$2\"}" "$API/api/partner/events/$1/purchases"); echo "$c $(cat "$J/api.json")"; }
ticket() { api "$API/api/partner/tickets/$1"; echo; }
# assentos <id_evento> -> availableSeats na listagem, ou "ausente"
assentos() { api "$API/api/partner/events" | EV="$1" node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const e=JSON.parse(s).find(x=>x.id===process.env.EV);console.log(e?e.availableSeats:"ausente")})'; }
# rajada_api <id_evento> [n=30] -> contagem por status HTTP (comando do passo 15)
rajada_api() { seq "${2:-30}" | xargs -P "${2:-30}" -I{} curl -s -o /dev/null -w '%{http_code}\n' -X POST -H "X-Api-Key: $KEY" -H 'Content-Type: application/json' -d '{"buyerEmail":"carga{}@example.com","cardNumber":"4000000000000001"}' "$API/api/partner/events/$1/purchases" | sort | uniq -c; }
# rajada_vitrine <apelido> <id_evento> [n=30] [cartao] -> contagem por status HTTP
rajada_vitrine() { seq "${3:-30}" | xargs -P "${3:-30}" -I{} curl -s -o /dev/null -w '%{http_code}\n' -b "$J/$1.jar" --data-urlencode "numeroCartao=${4:-4000000000000001}" "$WEB/eventos/$2/comprar" | sort | uniq -c; }
# gates com log; teste_passou <ID> conta as linhas de teste aprovado com o ID no nome
rodar_gates() { ./scripts/gates.sh > "$J/gates.log" 2>&1; echo "exit=$?"; }
teste_passou() { grep -E "(✓|√)" "$J/gates.log" | grep -c -- "$1"; }
teste_falhou() { grep -E "(×|✗|FAIL)" "$J/gates.log" | grep -c -- "$1"; }
```
