# Spec F03 — Compra, gateway simulado e Meus ingressos

PRD: §6 F03. Wave W3. Consome: F01, F02.

## Decisões técnicas

- **Status no banco** com os valores da API (`pending`, `confirmed`, `declined`, `cancelled`, `refunded`). A interface traduz por `ROTULO_STATUS`.
- **Isolamento:** READ COMMITTED (o padrão do Postgres). A garantia de R07 vem da trava da linha do evento, não do nível de isolamento. Como em READ COMMITTED cada instrução tira um snapshot novo, a contagem feita **numa consulta separada, depois** de obter a trava enxerga todas as compras confirmadas por quem segurou a trava antes. Uma contagem embutida na mesma instrução do `FOR UPDATE` (subconsulta) usaria um snapshot anterior à espera e poderia vender além da lotação: isso é proibido.
- **Pool:** `max: 40` (definido na F01). Comporta 30 compras simultâneas, o worker e as requisições web. As compras ficam em fila na trava do evento, cada uma segurando uma conexão; as que não conseguem conexão esperam no pool (até 10 s), e nenhuma pede uma segunda conexão enquanto segura a trava (regra de `comEventoTravado`, F02). O Postgres padrão aceita 100 conexões.
- **Gateway persistido:** a compra sorteia `{ aprovado, atrasoMs }` e grava `respostas_gateway(ingresso_id, aprovado, responder_em = now() + atrasoMs)` **na mesma transação** do ingresso. O número do cartão só existe em memória durante a requisição, e só `cartao_final` (4 dígitos) é gravado.
- **Worker:** `iniciarWorkerGateway(200)` roda no processo do app, depois do `listen`, com `setInterval` de 200 ms (máximo permitido: 250 ms) e sem reentrância: se o ciclo anterior não terminou, o tique é pulado. A cada ciclo, lê `SELECT ingresso_id FROM respostas_gateway WHERE processada_em IS NULL AND responder_em <= now() ORDER BY responder_em LIMIT 100` e chama `aplicarRespostaGateway` para cada um, em sequência. Ao reiniciar, as respostas vencidas são processadas no primeiro ciclo.
- **Erro no worker:** cada chamada de `aplicarRespostaGateway` fica no seu próprio `try/catch`. Um erro (deadlock, conexão perdida, timeout do pool) é logado com `ingressoId` e `err.message`, sem corpo nem cartão, e o laço segue para o próximo ingresso. Como a transação daquele ingresso sofre `ROLLBACK`, `processada_em` continua nulo e ele é tentado de novo no ciclo seguinte. A consulta do lote também fica num `try/catch`: se ela falhar, o erro é logado e o ciclo termina. Nada no worker relança erro, e o `setInterval` nunca para por causa de erro. O processo também registra `process.on('unhandledRejection')` só para logar, sem sair.
- **Atrasos:** `sortearResposta` usa `CATRACA_GATEWAY_ESCALA` (padrão `1`), que multiplica o atraso. Só `compose.gates.yml` define a variável (`0.01`). Rápidos: `2000 + aleatorio() * 2000` ms; lentos: `31000 + aleatorio() * 7000` ms. Pior caso de confirmação de um rápido: 4.000 ms + 200 ms do intervalo + o processamento, abaixo de 5 s.
- **Código:** 8 sorteios com `crypto.randomInt(31)` sobre `ABCDEFGHJKLMNPQRSTUVWXY23456789`. Se der colisão de `UNIQUE`, tenta de novo dentro de um `SAVEPOINT`, até 5 vezes.
- **`atualizado_em`:** muda em toda troca de status (gateway, cancelamento). Os contratos medem prazos com `atualizado_em - criado_em`.

## Transação de compra (`comprarIngresso`), passo a passo

1. Fora da transação: `cartaoValido(numeroCartao)` (string de exatamente 16 dígitos `^\d{16}$`). Se falhar → `{ ok: false, motivo: 'cartao_invalido' }`.
2. Sortear a resposta: `sortearResposta(numeroCartao)`. Guardar `cartaoFinal = numeroCartao.slice(-4)` e descartar o número.
3. `comEventoTravado(eventoId, async (tx, evento) => …)`. Dentro dele: `BEGIN` e `SELECT … FROM eventos WHERE id = $1 FOR UPDATE` (primeira instrução). Se o evento não existe, `comEventoTravado` devolve `null` → `evento_indisponivel`.
4. Se `!eventoVendavel(evento)` → `evento_indisponivel`. A transação termina sem nenhuma escrita.
5. **Consulta separada:** `ocupadas = await vagasOcupadas(tx, eventoId)` = `SELECT count(*) FROM ingressos WHERE evento_id = $1 AND status IN ('pending','confirmed')`.
6. Se `evento.lotacao - ocupadas <= 0` → `sold_out`.
7. `INSERT INTO ingressos (id, evento_id, codigo, status='pending', canal, comprador_id, comprador_email, preco_centavos = evento.precoCentavos, cartao_final, criado_em = now(), atualizado_em = now())`, com o código e as tentativas de `SAVEPOINT`.
8. `INSERT INTO respostas_gateway (ingresso_id, aprovado, responder_em) VALUES ($1, $2, now() + make_interval(secs => $3 / 1000.0))`.
9. `COMMIT` e devolver `{ ok: true, ingresso }`. A resposta HTTP sai sem esperar o gateway.

## `aplicarRespostaGateway(ingressoId)`, passo a passo

1. `SELECT evento_id FROM ingressos WHERE id = $1`, sem trava (o `evento_id` não muda). Se não existe → `'inexistente'`.
2. `comEventoTravado(evento_id, …)`: trava o **evento** primeiro.
3. `SELECT status FROM ingressos WHERE id = $1 FOR UPDATE` e depois `SELECT aprovado, processada_em FROM respostas_gateway WHERE ingresso_id = $1 FOR UPDATE`.
4. Se `processada_em IS NOT NULL` → `'ignorada'`.
5. Se `status = 'pending'` **e** `evento.status <> 'cancelado'`: `UPDATE ingressos SET status = (aprovado ? 'confirmed' : 'declined'), atualizado_em = now()`.
6. `UPDATE respostas_gateway SET processada_em = now()` em todos os casos. Devolve `'aplicada'` se mudou o status, senão `'ignorada'`.

A função não olha `responder_em`: o worker decide quando chamar, e os testes podem chamá-la direto para simular resposta atrasada.

## Arquivos

| Arquivo | Ação |
|---|---|
| `src/migracoes/003_ingressos.sql` | cria |
| `src/ingressos/tipos.ts` | cria: `StatusIngresso`, `CanalVenda`, `Ingresso`, `ROTULO_STATUS` |
| `src/ingressos/codigo.ts` | cria: `gerarCodigo` |
| `src/ingressos/gateway.ts` | cria: `sortearResposta`, `aplicarRespostaGateway` |
| `src/ingressos/worker.ts` | cria: `iniciarWorkerGateway` |
| `src/ingressos/compra.ts` | cria: `Comprador`, `ResultadoCompra`, `cartaoValido`, `comprarIngresso` |
| `src/ingressos/repositorio.ts` | cria: `buscarIngresso`, `buscarIngressoPorCodigo`, `listarIngressosDoParticipante` |
| `src/ingressos/rotas.ts` | cria: `POST /eventos/{id}/comprar`, `GET /meus-ingressos` |
| `src/eventos/vagas.ts` | modifica: corpo real de `vagasOcupadas` e nova `vagasDisponiveis` |
| `src/eventos/rotas-publicas.ts` | modifica: formulário `comprar` ou `Ingressos esgotados` em `/eventos/{id}` e selo de esgotado na vitrine. Exporta `paginaEvento(req, evento, disponiveis, aviso?)`, que a rota de compra usa nas respostas 422 e 409 |
| `src/web/provisorias.ts` | remove (a última rota provisória era `/meus-ingressos`) |
| `src/app.ts` | modifica: uma linha `rotasCompra` |
| `src/main.ts` | modifica: `iniciarWorkerGateway(200)` depois do `listen`; parar o worker no `SIGTERM` |
| `test/apoio-ingressos.ts` | cria: `esperarStatusTeste` |
| `test/ingressos/*.test.ts` | cria |

## Banco

`003_ingressos.sql`:

```sql
CREATE TABLE ingressos (
  id text PRIMARY KEY,
  evento_id text NOT NULL REFERENCES eventos(id),
  codigo char(8) NOT NULL UNIQUE,
  status text NOT NULL CHECK (status IN ('pending','confirmed','declined','cancelled','refunded')),
  canal text NOT NULL CHECK (canal IN ('vitrine','api')),
  comprador_id text REFERENCES usuarios(id),
  comprador_email text NOT NULL,
  preco_centavos integer NOT NULL CHECK (preco_centavos > 0),
  cartao_final char(4) NOT NULL,
  check_in_em timestamptz,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ingressos_evento_status ON ingressos (evento_id, status);
CREATE INDEX ingressos_comprador ON ingressos (comprador_id);
CREATE TABLE respostas_gateway (
  ingresso_id text PRIMARY KEY REFERENCES ingressos(id),
  aprovado boolean NOT NULL,
  responder_em timestamptz NOT NULL,
  processada_em timestamptz
);
CREATE INDEX respostas_pendentes ON respostas_gateway (responder_em) WHERE processada_em IS NULL;
```

## Rotas

`POST /eventos/{id}/comprar` (campo `numeroCartao`), na ordem:
1. `requireParticipante`: visitante → 303 `/entrar`; organizador → 403 `Acesso restrito a participantes`.
2. `buscarEvento`: se não existe ou `!eventoVendavel` → 404 `Evento não encontrado`.
3. `!cartaoValido` → 422 com a página do evento e `<p id="aviso">Cartão deve ter 16 dígitos</p>`.
4. `comprarIngresso(id, { canal: 'vitrine', usuarioId, email }, numero)`: `evento_indisponivel` → 404 `Evento não encontrado`; `sold_out` → 409 com a página do evento, `<p id="aviso">Ingressos esgotados</p>` e `<p class="esgotado">Ingressos esgotados</p>`; ok → 303 `Location: /meus-ingressos`.

`GET /eventos/{id}`: se `vagasDisponiveis > 0`, mostra `<form id="comprar" method="post" action="/eventos/{id}/comprar">` com `<input name="numeroCartao">`; senão, `<p class="esgotado">Ingressos esgotados</p>` no lugar do formulário. Visitante também vê o formulário (o POST o manda para `/entrar`).

`GET /`: cada `<article class="evento">` com 0 vagas disponíveis inclui `<p class="esgotado">Ingressos esgotados</p>`.

`GET /meus-ingressos` (`requireParticipante`): tabela com uma `<tr>` por ingresso **numa única linha de HTML**, mais recentes primeiro: `<tr data-ingresso="{id}"><td class="evento">{nome}</td><td class="status">{rótulo}</td><td class="codigo">{codigo}</td></tr>`. Só mostra ingressos com `comprador_id` = usuário logado. Sem ingressos: `Nenhum ingresso`.

## Interfaces providas

```ts
export type StatusIngresso = 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'refunded';
export type CanalVenda = 'vitrine' | 'api';
export interface Ingresso { id: string; eventoId: string; codigo: string; status: StatusIngresso; canal: CanalVenda; compradorId: string | null; compradorEmail: string; precoCentavos: number; checkInEm: Date | null }
export const ROTULO_STATUS: Record<StatusIngresso, string>;
export type Comprador = { canal: 'vitrine'; usuarioId: string; email: string } | { canal: 'api'; email: string };
export type ResultadoCompra = { ok: true; ingresso: Ingresso } | { ok: false; motivo: 'cartao_invalido' | 'evento_indisponivel' | 'sold_out' };
export function cartaoValido(numero: unknown): numero is string;
export function comprarIngresso(eventoId: string, comprador: Comprador, numeroCartao: string): Promise<ResultadoCompra>;
export function vagasDisponiveis(db: Consultavel, evento: Evento): Promise<number>;
export function buscarIngresso(db: Consultavel, ingressoId: string): Promise<Ingresso | null>;
export function buscarIngressoPorCodigo(db: Consultavel, codigo: string): Promise<Ingresso | null>;
export interface RespostaSorteada { aprovado: boolean; atrasoMs: number }
export function sortearResposta(numeroCartao: string, opcoes?: { escala?: number; aleatorio?: () => number }): RespostaSorteada;
export function aplicarRespostaGateway(ingressoId: string): Promise<'aplicada' | 'ignorada' | 'inexistente'>;
export function iniciarWorkerGateway(intervaloMs?: number): () => Promise<void>;
export function esperarStatusTeste(ingressoId: string, status: StatusIngresso, timeoutMs: number): Promise<void>;
```

- `ROTULO_STATUS = { pending: 'pendente', confirmed: 'confirmado', declined: 'recusado', cancelled: 'cancelado', refunded: 'estornado' }`.
- `vagasDisponiveis(db, e)` = `e.status === 'cancelado' ? 0 : Math.max(0, e.lotacao - await vagasOcupadas(db, e.id))`.
- `buscarIngresso` devolve `null` para ID fora de `^tkt_[a-z0-9]{12}$` sem consultar o banco. `buscarIngressoPorCodigo` compara o código exatamente; quem chama normaliza antes.
- `iniciarWorkerGateway` devolve uma função que para o worker e espera o ciclo corrente terminar.

## Interfaces consumidas

```ts
export type Consultavel = Pool | PoolClient; // de F01
export type Tx = PoolClient; // de F01
export const pool: Pool; // de F01
export type Papel = 'organizador' | 'participante'; // de F01
export interface Usuario { id: string; nome: string; email: string; papel: Papel } // de F01
export function usuarioAtual(req: FastifyRequest): Usuario | null; // de F01
export function requireParticipante(req: FastifyRequest, reply: FastifyReply): Promise<void>; // de F01
export function esc(valor: unknown): string; // de F01
export function pagina(opcoes: { titulo: string; usuario: Usuario | null; corpo: string; aviso?: string }): string; // de F01
export function novoId(prefixo: 'usr' | 'evt' | 'tkt' | 'ses'): string; // de F01
export function montarApp(): Promise<FastifyInstance>; // de F01
export function criarUsuarioTeste(papel: Papel): Promise<Usuario & { senha: string }>; // de F01
export function cookieDe(app: FastifyInstance, email: string, senha: string): Promise<string>; // de F01
export type StatusEvento = 'rascunho' | 'publicado' | 'cancelado'; // de F02
export interface Evento { id: string; organizadorId: string; nome: string; iniciaEm: Date; local: string; lotacao: number; precoCentavos: number; status: StatusEvento } // de F02
export function buscarEvento(db: Consultavel, eventoId: string): Promise<Evento | null>; // de F02
export function eventoVendavel(evento: Evento): boolean; // de F02
export function listarEventosVendaveis(db: Consultavel): Promise<Evento[]>; // de F02
export function comEventoTravado<T>(eventoId: string, fn: (tx: Tx, evento: Evento) => Promise<T>): Promise<T | null>; // de F02
export function vagasOcupadas(db: Consultavel, eventoId: string): Promise<number>; // de F02
export function responderEventoNaoEncontrado(req: FastifyRequest, reply: FastifyReply): FastifyReply; // de F02
export function formatarReais(centavos: number): string; // de F02
export function formatarDataHora(data: Date): string; // de F02
export function criarEventoTeste(organizadorId: string, dados?: Partial<Omit<Evento, 'id' | 'organizadorId'>>): Promise<Evento>; // de F02
export interface FormEvento { nome: string; iniciaEm: string; local: string; lotacao: string; preco: string } // de F02
export type ResultadoEdicao = { ok: true; evento: Evento } | { ok: false; status: 404 | 409 | 422; erro: string }; // de F02
export function atualizarEvento(organizadorId: string, eventoId: string, form: FormEvento): Promise<ResultadoEdicao>; // de F02
```

## Testes (nos gates, com `CATRACA_GATEWAY_ESCALA=0.01`)

O `montarApp()` não inicia o worker (só o `main.ts` inicia). Todo arquivo de teste que espera resposta do gateway, desta feature ou das seguintes, chama `iniciarWorkerGateway(20)` no `beforeAll` e a função de parada no `afterAll`. Como `fileParallelism` é `false`, há no máximo um worker por vez. Mesmo assim, `aplicarRespostaGateway` é idempotente sob a trava, então um worker a mais não muda o resultado.

- `F03-AC04`: chama `sortearResposta` com `escala: 1` explícita, 10.000 vezes por final.
- `F03-AC07`: 20 rodadas × 30 `comprarIngresso` em `Promise.all`. Durante a rajada, um laço paralelo amostra `vagasOcupadas` a cada 5 ms e verifica ≤ 5.
- `F03-AC10`: 100.000 códigos.
- `F03-AC13`: muda o status para `cancelled`/`refunded`/`declined` e chama `aplicarRespostaGateway`.
- `F03-AC15`: 20 rodadas de 30 compras + `aplicarRespostaGateway` de todas, simultâneos, sem `40P01`. Também 30 `inject` HTTP simultâneos sem nenhum 500.
- `X-F02-F03-04`: 20 rodadas de 30 compras + 10 edições de lotação (alternando 3 e 5) via `atualizarEvento`, verificando `ocupadas ≤ lotacao` ao final de cada rodada e nenhum `40P01`.
- `F03-AC17 worker continua depois de erro`: com `vi.mock` parcial de `src/ingressos/gateway` (o worker importa `aplicarRespostaGateway` desse módulo), a função lança erro na primeira chamada para um ingresso escolhido e delega ao original nas demais. Três ingressos pendentes têm resposta vencida, e o escolhido fica no meio da ordem de `responder_em`. Com o worker rodando, o teste verifica que os três saem de `pending` e ficam com `processada_em` preenchido, que o escolhido foi chamado pelo menos 2 vezes e só mudou de status depois da segunda chamada, que o logger capturado tem uma linha de erro com o id dele, e que o worker continua ativo depois disso: uma quarta compra feita em seguida também é processada.
- `F03-AC01`, `AC02`, `AC03`, `AC05`, `AC06`, `AC08`, `AC09`, `AC11`, `AC12` (procura o número nos logs capturados), `AC14`, `AC17` (para o worker, compra, reinicia o worker e espera o status) e `X-F02-F03-01` a `03`.

## Riscos

- O tempo de 5 s depende do intervalo de 200 ms. Não aumente o intervalo.
- Um ingresso que falha sempre é tentado a cada ciclo e gera uma linha de log a cada 200 ms. Só com 100 desses o lote (`LIMIT 100`) deixaria de chegar aos demais. Não há caso conhecido de falha permanente, porque `aplicarRespostaGateway` só lê e atualiza linhas que existem; por isso o MVP não tem contador de tentativas.
- `docker compose restart app` durante uma compra em andamento pode abortar só aquela transação (nada é gravado pela metade).
