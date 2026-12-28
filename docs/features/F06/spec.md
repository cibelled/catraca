# Spec F06 — Check-in e painel

PRD: §6 F06. Wave W5. Consome: F02, F03, F04, F05.

## Decisões técnicas

- **Check-in sob trava do evento:** `fazerCheckin` roda em `comEventoTravado(eventoId)` e só então faz `SELECT … FROM ingressos WHERE codigo = $1 FOR UPDATE`. Check-ins simultâneos do mesmo evento ficam em fila, então o mesmo código só recebe `Entrada liberada` uma vez (F06-AC11).
- **Normalização do código:** `trim()` + `toUpperCase()`. Se o resultado não casa com `^[A-HJ-NP-Y2-9]{8}$`, vai direto para `Ingresso inválido para este evento`, ainda dentro da trava, para manter a mesma ordem de decisão.
- **Ordem exata do R10** (a primeira verdadeira decide):
  1. ingresso não encontrado ou `ingresso.eventoId !== eventoId` → `Ingresso inválido para este evento`;
  2. `evento.status === 'cancelado'` → `Evento cancelado`;
  3. `ingresso.status !== 'confirmed'` → `Ingresso não confirmado`;
  4. `ingresso.checkInEm !== null` → `Ingresso já utilizado`;
  5. `UPDATE ingressos SET check_in_em = now() WHERE id = $1` → `Entrada liberada`.

  Só o passo 5 escreve. `atualizado_em` **não** muda no check-in, porque mede mudança de status.
- **Evento cancelado:** o formulário de check-in continua na página (o PRD fixa essa opção), e a lista acima vale.
- **Painel numa leitura só:** uma consulta agregada, sem trava:

  ```sql
  SELECT count(*) FILTER (WHERE status = 'confirmed')                          AS confirmados,
         count(*) FILTER (WHERE status = 'pending')                            AS pendentes,
         count(*) FILTER (WHERE status = 'confirmed' AND check_in_em IS NOT NULL) AS checkins,
         coalesce(sum(preco_centavos) FILTER (WHERE status = 'confirmed'), 0)  AS receita_centavos,
         count(*) FILTER (WHERE status = 'refunded')                           AS estornados
  FROM ingressos WHERE evento_id = $1
  ```

  `vagasDisponiveis = evento.status === 'cancelado' ? 0 : max(0, lotacao − confirmados − pendentes)`. Isso é o R05 calculado a partir do mesmo snapshot; um teste garante que é igual a `vagasDisponiveis(pool, evento)` da F03 fora de concorrência.
- **HTML:** no lugar de `<!-- secao:checkin -->`, vai `<section id="secao-checkin"><h2>Check-in</h2><form id="checkin" method="post" action="/organizador/eventos/{id}/checkin"><label>Código do ingresso <input name="codigo" autocomplete="off"></label><button>Validar</button></form></section>`. No lugar de `<!-- secao:painel -->`, vai `<section id="painel"><h2>Painel</h2><dl>` com, nesta ordem, `<dt>Confirmados</dt><dd data-painel="confirmados">N</dd>`, `Pendentes`/`pendentes`, `Check-ins`/`checkins`, `Vagas disponíveis`/`vagas`, `Receita`/`receita` (`formatarReais`) e `Estornados`/`estornados`.

## Rotas

`POST /organizador/eventos/{id}/checkin` (campo `codigo`), na ordem: `requireOrganizador` → `eventoDoOrganizadorOu404` (404 `Evento não encontrado` para evento alheio, sem dados) → `fazerCheckin` → 200 com `paginaGestao(eventoAtualizado, usuario, mensagem)`. A mensagem sai em `<p id="aviso">`, e o painel já reflete o check-in.

`paginaGestao` (F02) passa a chamar `calcularPainel` para montar a seção do painel.

## Arquivos

| Arquivo | Ação |
|---|---|
| `src/checkin/servico.ts` | cria: `MensagemCheckin`, `fazerCheckin` |
| `src/checkin/painel.ts` | cria: `Painel`, `calcularPainel` |
| `src/checkin/rotas.ts` | cria: `rotasCheckin` |
| `src/eventos/gestao.ts` | modifica: seções de check-in e painel |
| `src/app.ts` | modifica: uma linha `rotasCheckin` |
| `test/checkin/*.test.ts`, `test/checkin/apoio-checkin.ts` | cria |
| `test/eventos/gestao.test.ts` | modifica: `F02-AC07` deixa de exigir os marcadores `<!-- secao:checkin -->` e `<!-- secao:painel -->`, que esta feature substitui |
| `README.md` | modifica: seções "Check-in e painel" e "Decisões", mapa dos artefatos e links dos PRs da W4 |

## Interfaces providas

```ts
export type MensagemCheckin = 'Ingresso inválido para este evento' | 'Evento cancelado' | 'Ingresso não confirmado' | 'Ingresso já utilizado' | 'Entrada liberada';
export function fazerCheckin(eventoId: string, codigo: string): Promise<MensagemCheckin>;
export interface Painel { confirmados: number; pendentes: number; checkins: number; vagasDisponiveis: number; receitaCentavos: number; estornados: number }
export function calcularPainel(db: Consultavel, evento: Evento): Promise<Painel>;
export function rotasCheckin(app: FastifyInstance): Promise<void>;
```

- `fazerCheckin` presume que a posse já foi conferida pela rota; se o evento não existe, devolve `Ingresso inválido para este evento`.

## Interfaces consumidas

```ts
export type Consultavel = Pool | PoolClient; // de F01
export type Tx = PoolClient; // de F01
export const pool: Pool; // de F01
export type Papel = 'organizador' | 'participante'; // de F01
export interface Usuario { id: string; nome: string; email: string; papel: Papel } // de F01
export function usuarioAtual(req: FastifyRequest): Usuario | null; // de F01
export function requireOrganizador(req: FastifyRequest, reply: FastifyReply): Promise<void>; // de F01
export function montarApp(): Promise<FastifyInstance>; // de F01
export function criarUsuarioTeste(papel: Papel): Promise<Usuario & { senha: string }>; // de F01
export function cookieDe(app: FastifyInstance, email: string, senha: string): Promise<string>; // de F01
export type StatusEvento = 'rascunho' | 'publicado' | 'cancelado'; // de F02
export interface Evento { id: string; organizadorId: string; nome: string; iniciaEm: Date; local: string; lotacao: number; precoCentavos: number; status: StatusEvento } // de F02
export function buscarEvento(db: Consultavel, eventoId: string): Promise<Evento | null>; // de F02
export function buscarEventoDoOrganizador(db: Consultavel, organizadorId: string, eventoId: string): Promise<Evento | null>; // de F02
export function comEventoTravado<T>(eventoId: string, fn: (tx: Tx, evento: Evento) => Promise<T>): Promise<T | null>; // de F02
export function eventoDoOrganizadorOu404(req: FastifyRequest, reply: FastifyReply): Promise<Evento | null>; // de F02
export function responderEventoNaoEncontrado(req: FastifyRequest, reply: FastifyReply): FastifyReply; // de F02
export interface FormEvento { nome: string; iniciaEm: string; local: string; lotacao: string; preco: string } // de F02
export function paginaGestao(evento: Evento, usuario: Usuario, aviso?: string, valores?: FormEvento): Promise<string>; // de F02
export function formatarReais(centavos: number): string; // de F02
export function criarEventoTeste(organizadorId: string, dados?: Partial<Omit<Evento, 'id' | 'organizadorId'>>): Promise<Evento>; // de F02
export type StatusIngresso = 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'refunded'; // de F03
export type CanalVenda = 'vitrine' | 'api'; // de F03
export type Comprador = { canal: 'vitrine'; usuarioId: string; email: string } | { canal: 'api'; email: string }; // de F03
export type ResultadoCompra = { ok: true; ingresso: Ingresso } | { ok: false; motivo: 'cartao_invalido' | 'evento_indisponivel' | 'sold_out' }; // de F03
export interface Ingresso { id: string; eventoId: string; codigo: string; status: StatusIngresso; canal: CanalVenda; compradorId: string | null; compradorEmail: string; precoCentavos: number; checkInEm: Date | null } // de F03
export function comprarIngresso(eventoId: string, comprador: Comprador, numeroCartao: string): Promise<ResultadoCompra>; // de F03
export function vagasDisponiveis(db: Consultavel, evento: Evento): Promise<number>; // de F03
export function buscarIngressoPorCodigo(db: Consultavel, codigo: string): Promise<Ingresso | null>; // de F03
export function esperarStatusTeste(ingressoId: string, status: StatusIngresso, timeoutMs: number): Promise<void>; // de F03
export function iniciarWorkerGateway(intervaloMs?: number): () => Promise<void>; // de F03
export type ResultadoCancelamento = 'cancelado' | 'nao_encontrado' | 'rascunho' | 'ja_cancelado'; // de F05
export function cancelarEvento(organizadorId: string, eventoId: string): Promise<ResultadoCancelamento>; // de F05
```

Interfaces HTTP consumidas da F04: `POST /api/partner/events/{eventId}/purchases` e `GET /api/partner/tickets/{ticketId}` (campo `checkedIn`), usadas nos testes e no contrato.

`buscarIngressoPorCodigo` não serve aqui porque não trava a linha: `fazerCheckin` faz a própria consulta `FOR UPDATE` dentro da trava. A função da F03 é usada só nos testes, para conferir o resultado.

## Testes (nos gates)

`F06-AC01` a `F06-AC11`, com o ID no nome. Destaques:
- `F06-AC07`: compara `calcularPainel` com uma consulta SQL independente e com `vagasDisponiveis` da F03.
- `F06-AC11`: 20 rodadas, cada uma com um ingresso confirmado novo e 20 `fazerCheckin` em `Promise.all` → 1 `Entrada liberada` e 19 `Ingresso já utilizado`.
- Os cross-feature `X-F02-F06-*`, `X-F03-F06-*`, `X-F04-F06-*`, `X-F05-F06-*` e `X-F04-F05-01`, com compras pela API via `app.inject`.
