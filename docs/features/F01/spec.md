# Spec F01 — Harness, seed, contas e acesso

PRD: §6 F01. Wave W1. Consome: nada.

## Decisões técnicas

- **Runtime:** Node 24 (LTS) em `node:24-bookworm-slim`; TypeScript compilado com `tsc` para `dist/`. O host precisa só de Docker, Git, bash e Node (Node só para `npm install` local, para o editor e para as funções de apoio dos contratos).
- **Web:** Fastify 5, `@fastify/formbody` e `@fastify/cookie`. HTML gerado com template strings e `esc()`, sem engine de templates.
- **Banco:** Postgres 17 (`postgres:17-alpine`) e `pg` (node-postgres) com `Pool` (`max: 40`, `connectionTimeoutMillis: 10000`).
- **Migrações:** arquivos `src/migracoes/NNN_nome.sql` aplicados em ordem por `src/migrar.ts`, com a tabela `migracoes(nome text primary key, aplicada_em timestamptz)` e `pg_advisory_lock(4242)` durante a execução.
- **Senhas:** `bcryptjs` com custo 10 (hash começa com `$2`). Não usa módulo nativo.
- **Sessão:** tabela `sessoes`, cookie `catraca_sessao` (`HttpOnly`, `SameSite=Lax`, `Path=/`, sem `Secure` porque roda em localhost). Um hook `onRequest` carrega o usuário em `req.usuario`.
- **Testes:** Vitest com `fileParallelism: false` e reporter `verbose`; HTTP via `app.inject()`. Cada teste cria os próprios dados com e-mails únicos e nunca faz `TRUNCATE`.
- **Lint:** ESLint 9 (flat config) + `typescript-eslint` recommended.
- **Logger:** logger do Fastify com serializers que registram só `method`, `url` e `statusCode`, nunca corpo nem cabeçalhos. De um erro, registra só tipo, código, mensagem e stack. `CATRACA_LOG` define o nível (padrão `info`; os testes usam `silent`).
- **Inicialização do app** (`src/main.ts`): `migrar()` → `semear()` → `listen(0.0.0.0:3000)`. A F03 acrescenta o worker depois do `listen`.

## Arquivos

| Arquivo | Conteúdo |
|---|---|
| `package.json`, `package-lock.json` | scripts `build`, `start`, `gates:interno` (`tsc --noEmit && eslint . && vitest run --reporter=verbose`), `seed` |
| `tsconfig.json`, `tsconfig.build.json`, `eslint.config.js`, `vitest.config.ts` | `tsconfig.json` checa `src` e `test`; `tsconfig.build.json` compila só `src` para `dist/`; `vitest.config.ts` com `globalSetup: test/setup-global.ts` (migra e semeia o banco de teste) |
| `Dockerfile` | estágios `deps` (`npm ci`), `testes` (código + devDeps, `CMD npm run gates:interno`), `build` (`tsc` + `npm prune --omit=dev`) e `app` (`node dist/main.js`, usuário `node`). Copia `src/migracoes/*.sql` para `dist/migracoes/` |
| `.gitignore` | `node_modules/`, `dist/`, `.env` |
| `.dockerignore` | `node_modules`, `dist`, `.git`; **não** ignora `test/` |
| `compose.yml` | serviços `db` (volume `pgdata`, healthcheck `pg_isready`, **sem porta no host**) e `app` (`ports: "${CATRACA_PORTA:-3000}:3000"`, `depends_on: db healthy`, healthcheck em `/saude`) |
| `compose.gates.yml` | serviços `db` (`tmpfs: /var/lib/postgresql/data`, healthcheck `pg_isready`, sem porta no host) e `testes` (build target `testes`, `depends_on: db healthy`, `DATABASE_URL` do `db` deste arquivo, `CATRACA_GATEWAY_ESCALA=0.01`, `NO_COLOR=1`). Nenhum dos dois arquivos usa `container_name` nem volume com nome fixo: tudo deriva do nome do projeto |
| `scripts/up.sh`, `scripts/down.sh`, `scripts/gates.sh` | ver abaixo |
| `src/config.ts` | lê `DATABASE_URL` (padrão `postgres://catraca:catraca@db:5432/catraca`) |
| `src/db.ts` | `pool`, `transacao`, tipos `Tx` e `Consultavel` |
| `src/ids.ts` | `novoId` |
| `src/migrar.ts`, `src/migracoes/001_usuarios.sql` | migrações |
| `src/seed.ts` | `semear()` idempotente |
| `src/app.ts` | `montarApp()`: cria o Fastify, registra plugins, o hook de sessão, as rotas e o handler 404 HTML |
| `src/main.ts` | inicialização |
| `src/auth/tipos.ts`, `src/auth/senhas.ts`, `src/auth/sessao.ts`, `src/auth/guardas.ts`, `src/auth/rotas.ts` | contas e sessão |
| `src/web/layout.ts` | `pagina()` e `esc()` |
| `src/web/provisorias.ts` | `/`, `/meus-ingressos` e `/organizador/eventos` provisórias |
| `src/log.ts` | `opcoesDeLog()` |
| `src/saude.ts` | `GET /saude` |
| `test/setup-global.ts`, `test/apoio.ts` | setup e helpers de teste |
| `test/auth.test.ts`, `test/seed.test.ts`, `test/acesso.test.ts`, `test/migrar.test.ts`, `test/log.test.ts` | testes da F01 |
| `README.md` | como rodar, endereços, credenciais (incluindo a chave de parceiro do PRD §3), mapa e decisões (seções preenchidas aos poucos) |

## Scripts

Todos começam com `set -euo pipefail` e `cd "$(dirname "$0")/.."`, e usam `P="${CATRACA_PROJETO:-catraca}"`.

- `up.sh`: `CATRACA_PORTA="${CATRACA_PORTA:-3000}" docker compose -p "$P" up -d --build --wait`, depois imprime `Catraca no ar em http://localhost:$CATRACA_PORTA`. A seed roda dentro do `app` na inicialização, então o `--wait` só termina com a seed aplicada.
- `down.sh`: `docker compose -p "$P" down --remove-orphans` (**sem `-v`**: o volume `${P}_pgdata` é preservado).
- `gates.sh`: `G="${P}-gates"`; `trap 'docker compose -p "$G" -f compose.gates.yml down -v --remove-orphans >/dev/null 2>&1 || true' EXIT`; depois `docker compose -p "$G" -f compose.gates.yml build testes` e `docker compose -p "$G" -f compose.gates.yml run --rm -T -e NO_COLOR=1 testes </dev/null`. O `-T` e o `</dev/null` deixam o script rodar em segundo plano ou com saída redirecionada sem pedir TTY nem ficar parado esperando a entrada; o `NO_COLOR=1` (também fixado no serviço `testes` do `compose.gates.yml`) tira os códigos de cor ANSI do log, para o `grep` dos contratos casar. O exit code é o do `run`.

Os três scripts entram no Git como executáveis: `git add scripts/*.sh && git update-index --chmod=+x scripts/up.sh scripts/down.sh scripts/gates.sh`. Assim, um clone no Linux, no macOS ou no WSL roda `./scripts/up.sh` direto, sem `chmod`. O `.gitattributes` (`eol=lf`) já garante o fim de linha. Não publica porta no host, então não colide com o produto nem com outro worktree.

## Banco

`001_usuarios.sql`:

```sql
CREATE TABLE usuarios (
  id text PRIMARY KEY,
  nome text NOT NULL,
  email text NOT NULL UNIQUE,          -- sempre minúsculo
  senha_hash text NOT NULL,
  papel text NOT NULL CHECK (papel IN ('organizador','participante')),
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE sessoes (
  id text PRIMARY KEY,                 -- ses_ + 12 chars; valor do cookie
  usuario_id text NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  criada_em timestamptz NOT NULL DEFAULT now()
);
```

A seed faz `INSERT ... ON CONFLICT (email) DO UPDATE SET nome, senha_hash, papel` para A, B e o participante (nomes e senhas no PRD §3).

## Rotas e comportamento

| Rota | Comportamento |
|---|---|
| `GET /saude` | 200 `{"ok":true}` |
| `GET /cadastro` | formulário (`nome`, `email`, `senha`) |
| `POST /cadastro` | validação na ordem: (1) algum campo vazio após `trim` → 422 `Preencha nome, e-mail e senha`; (2) e-mail fora de `^[^\s@]+@[^\s@]+\.[^\s@]+$` → 422 `E-mail inválido`; (3) e-mail já existe (comparação minúscula) → 422 `E-mail já cadastrado`. Sucesso: cria `participante` (qualquer campo `papel` enviado é ignorado), abre a sessão e responde 303 para `/` |
| `GET /entrar` | formulário (`email`, `senha`) |
| `POST /entrar` | e-mail inexistente ou senha errada → 401 `E-mail ou senha inválidos`. Sucesso: 303 para `/organizador/eventos` (organizador) ou `/` (participante) |
| `POST /sair` | apaga a sessão e o cookie; 303 para `/` |
| `GET /` (provisória) | 200, título `Catraca`, texto `Vitrine em breve` |
| `GET /meus-ingressos` (provisória) | `requireParticipante`; 200 com `Nenhum ingresso` |
| `GET /organizador/eventos` (provisória) | `requireOrganizador`; 200 com `Seus eventos` |
| qualquer outra | 404 HTML `Página não encontrada` |

Barreiras:
- `requireOrganizador`: sem sessão → 303 `Location: /entrar`; participante → 403, página com `<p id="aviso">Acesso restrito a organizadores</p>`.
- `requireParticipante`: sem sessão → 303 `Location: /entrar`; organizador → 403 com `<p id="aviso">Acesso restrito a participantes</p>`.

As mensagens de erro saem sempre em `<p id="aviso">`. O formulário reexibido mantém nome e e-mail, nunca a senha.

Layout: `<header>` com `Olá, {nome}` e um botão `Sair` (form POST `/sair`) quando há sessão, ou com os links `Entrar` e `Criar conta` quando não há.

## Interfaces providas

```ts
export type Consultavel = Pool | PoolClient;
export type Tx = PoolClient;
export const pool: Pool;
export function transacao<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
export type Papel = 'organizador' | 'participante';
export interface Usuario { id: string; nome: string; email: string; papel: Papel }
export function usuarioAtual(req: FastifyRequest): Usuario | null;
export function requireOrganizador(req: FastifyRequest, reply: FastifyReply): Promise<void>;
export function requireParticipante(req: FastifyRequest, reply: FastifyReply): Promise<void>;
export function esc(valor: unknown): string;
export function pagina(opcoes: { titulo: string; usuario: Usuario | null; corpo: string; aviso?: string }): string;
export function novoId(prefixo: 'usr' | 'evt' | 'tkt' | 'ses'): string;
export function montarApp(): Promise<FastifyInstance>;
export function criarUsuarioTeste(papel: Papel): Promise<Usuario & { senha: string }>;
export function cookieDe(app: FastifyInstance, email: string, senha: string): Promise<string>;
```

Onde ficam: `db.ts` (`Consultavel`, `Tx`, `pool`, `transacao`), `auth/tipos.ts` (`Papel`, `Usuario`), `auth/guardas.ts` (`usuarioAtual`, `require*`), `web/layout.ts` (`esc`, `pagina`), `ids.ts`, `app.ts` e `test/apoio.ts` (`criarUsuarioTeste`, `cookieDe`).

- `transacao` faz `BEGIN` (READ COMMITTED) → `fn` → `COMMIT`; em erro faz `ROLLBACK` e relança. Sempre libera o cliente.
- `pagina` inclui `<p id="aviso">{aviso}</p>` quando há `aviso`, com o texto escapado.
- `novoId` gera o prefixo, `_` e 12 caracteres de `[a-z0-9]` via `crypto.randomInt`.
- Em `montarApp`, cada feature registra as próprias rotas numa linha do bloco `// rotas das features`, uma linha por feature, em ordem de ID.

## Interfaces consumidas

Nenhuma.

## Testes (nos gates)

- `F01-AC02 seed idempotente`: rodar `semear()` duas vezes resulta em 3 usuários da seed.
- `F01-AC08 cadastro ...`: os três casos de validação (campo vazio, inclusive senha só com espaços; e-mail inválido; e-mail repetido) e o sucesso, inclusive com senha de 1 caractere.
- `F01-AC09 entrar e sair ...` e `F01-AC09 senha guardada como hash`.
- `F01-AC10 barreira organizador`: visitante, participante e organizador.
- `requireParticipante`: visitante 303 e organizador 403.

## Riscos

- `docker compose up --wait` exige Compose ≥ 2.17; o README declara isso como pré-requisito.
- Os scripts e os contratos usam bash; no Windows, rodam só no WSL (Git Bash não é suportado).
- Num clone feito no Windows fora do WSL, o bit de execução não aparece no disco; por isso a prova do modo é `git ls-files -s`, que lê o índice.
