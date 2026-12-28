# Spec F04 — API de parceiros

PRD: §6 F04. Wave W4, em paralelo com a F05. Consome: F02, F03.

## Decisões técnicas

- **Escopo encapsulado:** `app.register(rotasApiParceiros, { prefix: '/api/partner' })`. Tudo abaixo vale só dentro desse escopo, sem afetar as rotas HTML.
- **Chave:** hook `onRequest` (roda **antes** de ler o corpo). Compara `X-Api-Key` com `chaveParceiro()` via `crypto.timingSafeEqual` (com tamanhos iguais); se for diferente ou faltar → 401 `{"error":"unauthorized"}`. `chaveParceiro()` lê `CATRACA_CHAVE_PARCEIRO` com padrão `chave-parceiro-dev` (PRD §3).
- **Corpo cru:** `removeAllContentTypeParsers()` + `addContentTypeParser('*', { parseAs: 'string' }, (req, corpo, done) => done(null, corpo))`. O handler faz o `JSON.parse` sozinho. Isso elimina o 400 (JSON malformado ou vazio) e o 415 (tipo não suportado) do Fastify.
- **Erros do framework:** `setErrorHandler` do escopo. Erro com `statusCode` 400, 413 ou 415 → 422 `{"error":"invalid_request"}`. Qualquer outro → loga só `err.message` e responde 500 `{"error":"internal_error"}` (não deve acontecer; os gates verificam).
- **Rota inexistente** sob `/api/partner`: `setNotFoundHandler` do escopo, com o mesmo teste de chave (401) e depois 404 `{"error":"not_found"}`.
- **IDs estranhos:** `rewriteUrl` e `maxParamLength` vêm da F02. O limite era 2048 e a F04 o elevou para `maxHeaderSize`: acima dele, o roteador responde 414 antes do hook de chave, o que contraria F04-AC02. O formato válido é `^evt_[a-z0-9]{12}$` / `^tkt_[a-z0-9]{12}$`; qualquer outro vai direto para o 404 da rota, **depois** da validação do corpo.
- **`startsAt`:** `isoComOffset(d)` = horário de São Paulo com sufixo fixo `-03:00`, sem milissegundos (ex.: `2026-12-05T21:00:00-03:00`).
- **Respostas** sempre com `Content-Type: application/json; charset=utf-8`, JSON compacto (sem espaços), chaves na ordem das interfaces `EventoApi` e `TicketApi` e, na compra, na ordem `ticketId`, `code`, `status`.

## Ordem de verificação da compra (`POST /events/{eventId}/purchases`)

1. Chave (`onRequest`) → 401.
2. `Content-Type` diferente de `application/json` (parâmetros como `charset` são aceitos) → 422.
3. Corpo ausente ou vazio → 422.
4. `JSON.parse` falha → 422.
5. Resultado não é objeto simples (`null`, array, número, string) → 422.
6. `buyerEmail` não é string, passa de 254 caracteres, contém U+0000 (o Postgres não aceita, e viraria 500) ou não casa `^[^\s@]+@[^\s@]+\.[^\s@]+$` → 422.
7. `cardNumber` não é string ou `!cartaoValido` → 422. Campos extras são ignorados.
8. `eventId` fora do formato → 404 `{"error":"event_not_available"}`.
9. `comprarIngresso(eventId, { canal: 'api', email: buyerEmail }, cardNumber)`: `evento_indisponivel` → 404 `event_not_available`; `sold_out` → 409 `{"error":"sold_out"}`; ok → 202 `{"ticketId","code","status":"pending"}`.

## Demais rotas

- `GET /events` → 200, array de `EventoApi` a partir de `listarEventosVendaveis(pool)` (ordem `inicia_em`), com `availableSeats = vagasDisponiveis(pool, e)` e `priceCents = precoCentavos`.
- `GET /tickets/{ticketId}` → formato inválido ou inexistente → 404 `{"error":"ticket_not_found"}`; senão 200 `TicketApi` com `checkedIn = checkInEm !== null`. Ingressos de qualquer canal.

## Arquivos

| Arquivo | Ação | Conflito possível com F05 |
|---|---|---|
| `src/api/parceiros.ts` | cria (plugin, hooks e rotas) | não |
| `src/api/serializacao.ts` | cria (`EventoApi`, `TicketApi`, `isoComOffset`) | não |
| `src/api/chave.ts` | cria (`chaveParceiro`) | não |
| `src/app.ts` | modifica: **uma linha** `await app.register(rotasApiParceiros, { prefix: '/api/partner' })` no bloco `// rotas das features`; e `maxParamLength` passa a `maxHeaderSize` | **sim**: a F05 acrescenta `rotasCancelamento` no mesmo bloco. Na resolução, mantenha as duas linhas, em ordem de ID |
| `test/api/*.test.ts` | cria | não |
| `docs/estado.json` | modifica a linha da F04 | **sim**: linha vizinha da F05. Mantenha as duas alterações |
| `README.md` | modifica: seção "API de parceiros" (exemplos de `curl`) | baixo: a F05 não mexe nessa seção |

| `test/apoio*.ts` | não altera; helpers novos ficam em `test/api/` | não |

Conflito de comportamento, sem conflito de arquivo: a F05 muda o que acontece com evento `cancelado`, e a F04 depende disso em F04-AC05 e na listagem. As duas usam só `eventoVendavel` e `comprarIngresso` da F02/F03, que a F05 não altera, então a regra fica num lugar só. Depois do merge das duas, o contrato da F06 (X-F04-F05-01) prova a combinação.

A F04 **não altera** `src/ingressos/*`, `src/eventos/*` nem `src/web/*`. Se precisar, a mudança vai para a spec da feature dona, no mesmo PR (AGENTS.md, regra 6).

## Interfaces providas

```ts
export function rotasApiParceiros(app: FastifyInstance): Promise<void>;
export interface EventoApi { id: string; name: string; startsAt: string; priceCents: number; availableSeats: number }
export interface TicketApi { ticketId: string; code: string; eventId: string; status: StatusIngresso; checkedIn: boolean }
export function isoComOffset(data: Date): string;
export function chaveParceiro(): string;
```

Interfaces HTTP providas: as três rotas do brief, com os corpos exatos do PRD (F04-AC01 a AC08).

## Interfaces consumidas

```ts
export type Consultavel = Pool | PoolClient; // de F01
export const pool: Pool; // de F01
export function montarApp(): Promise<FastifyInstance>; // de F01
export type Papel = 'organizador' | 'participante'; // de F01
export interface Usuario { id: string; nome: string; email: string; papel: Papel } // de F01
export function criarUsuarioTeste(papel: Papel): Promise<Usuario & { senha: string }>; // de F01
export type StatusEvento = 'rascunho' | 'publicado' | 'cancelado'; // de F02
export interface Evento { id: string; organizadorId: string; nome: string; iniciaEm: Date; local: string; lotacao: number; precoCentavos: number; status: StatusEvento } // de F02
export function listarEventosVendaveis(db: Consultavel): Promise<Evento[]>; // de F02
export function eventoVendavel(evento: Evento): boolean; // de F02
export function criarEventoTeste(organizadorId: string, dados?: Partial<Omit<Evento, 'id' | 'organizadorId'>>): Promise<Evento>; // de F02
export type StatusIngresso = 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'refunded'; // de F03
export type CanalVenda = 'vitrine' | 'api'; // de F03
export type Comprador = { canal: 'vitrine'; usuarioId: string; email: string } | { canal: 'api'; email: string }; // de F03
export type ResultadoCompra = { ok: true; ingresso: Ingresso } | { ok: false; motivo: 'cartao_invalido' | 'evento_indisponivel' | 'sold_out' }; // de F03
export interface Ingresso { id: string; eventoId: string; codigo: string; status: StatusIngresso; canal: CanalVenda; compradorId: string | null; compradorEmail: string; precoCentavos: number; checkInEm: Date | null } // de F03
export function cartaoValido(numero: unknown): numero is string; // de F03
export function comprarIngresso(eventoId: string, comprador: Comprador, numeroCartao: string): Promise<ResultadoCompra>; // de F03
export function vagasDisponiveis(db: Consultavel, evento: Evento): Promise<number>; // de F03
export function buscarIngresso(db: Consultavel, ingressoId: string): Promise<Ingresso | null>; // de F03
export function esperarStatusTeste(ingressoId: string, status: StatusIngresso, timeoutMs: number): Promise<void>; // de F03
export function iniciarWorkerGateway(intervaloMs?: number): () => Promise<void>; // de F03
```

## Testes (nos gates)

`F04-AC01` a `F04-AC11`, com o ID no nome, via `app.inject`. Destaques:
- `F04-AC02`: 3 rotas × (sem cabeçalho, chave errada), mais sem chave com corpo `{`.
- `F04-AC04`: tabela com os 12 casos, todos em `evt_naoexiste000`, mais `buyerEmail` com U+0000 e corpo acima do limite do Fastify (413 → 422).
- `F04-AC05` e `AC08`: os ids estranhos, incluindo `%ZZ`.
- `F04-AC02`, `AC05` e `AC08`: ids de 2.049 e de 15.000 caracteres nas rotas com id, com e sem chave.
- `F04-AC09`: 20 rodadas de 30 `inject` simultâneos → 5 × 202 e 25 × 409.
- `X-F03-F04-04`: 15 `comprarIngresso` com canal `vitrine` + 15 `inject` na API, simultâneos, numa lotação de 5 → exatamente 5 ocupando vaga.
- Nenhum teste da API pode receber 500.
