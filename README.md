# Catraca

Venda de ingressos para eventos pequenos: vitrine para o participante, API para o parceiro, e gestão, painel e check-in para o organizador.

O que já funciona: ambiente, contas, sessão e barreiras de acesso (F01); criar, editar e publicar eventos, e a vitrine (F02). O andamento das features está em [`docs/estado.json`](docs/estado.json).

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

| O quê | Onde |
|---|---|
| Vitrine | http://localhost:3000/ |
| Página pública de um evento | `http://localhost:3000/eventos/{id}` |
| Entrar / criar conta | http://localhost:3000/entrar e http://localhost:3000/cadastro |
| Área do organizador | http://localhost:3000/organizador/eventos |
| Novo evento | http://localhost:3000/organizador/eventos/novo |
| Gestão de um evento (editar, publicar) | `http://localhost:3000/organizador/eventos/{id}` |
| Saúde | http://localhost:3000/saude |

## Credenciais de desenvolvimento

| Conta | E-mail | Senha |
|---|---|---|
| Organizador A | `org.a@example.com` | `catraca-org-a` |
| Organizador B | `org.b@example.com` | `catraca-org-b` |
| Participante | `participante@example.com` | `catraca-participante` |

Chave de parceiro (cabeçalho `X-Api-Key`, usada pela API de parceiros da F04): `chave-parceiro-dev`.

O cadastro cria só participantes. Organizadores vêm da seed, que roda a cada início do app e restaura nome, senha e papel dessas três contas.

## Eventos

- Todo evento nasce em rascunho e só aparece na vitrine depois de publicado. Rascunho e evento de outro organizador respondem 404.
- As datas são sempre do horário de São Paulo (`-03:00`), e o preço aceita `100`, `100,00` ou `100.00`.
- Quem altera um evento passa por `comEventoTravado`, que trava a linha dele antes de tudo. Dentro dela, só se usa a conexão recebida, nunca o `pool`.

## Mapa

| Caminho | Conteúdo |
|---|---|
| `scripts/` | subir, derrubar e rodar os gates |
| `compose.yml`, `compose.gates.yml`, `Dockerfile` | produto, gates e imagens |
| `src/main.ts`, `src/app.ts` | inicialização (migrações → seed → servidor) e montagem do app |
| `src/auth/` | contas, sessão e guardas de acesso |
| `src/eventos/` | eventos: regras, trava, vitrine e página de gestão |
| `src/web/` | layout, formatos e utilitários de HTTP |
| `src/migracoes/` | SQL versionado, aplicado em ordem de nome |
| `test/` | testes que rodam nos gates |
| `docs/` | PRD, specs, planos, contratos e avaliações |

Agentes começam pelo [`AGENTS.md`](AGENTS.md).
