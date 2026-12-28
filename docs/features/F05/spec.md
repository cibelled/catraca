# Spec F05 — Cancelamento de evento

PRD: §6 F05. Wave W4, em paralelo com a F04. Consome: F02, F03.

## Decisões técnicas

- **Cancelamento síncrono:** numa única transação sob `comEventoTravado`, o evento passa a `cancelado` e os ingressos mudam de status. O prazo de 10 s do R11 é cumprido com folga (a mudança fica visível no `COMMIT`).
- **Ordem de travas:** evento (por `comEventoTravado`) → ingressos (`UPDATE … WHERE evento_id`). É a mesma ordem de compra, edição, publicação, check-in e `aplicarRespostaGateway`, então não há ciclo de espera.
- **Respostas atrasadas:** `cancelarEvento` não mexe em `respostas_gateway`. O worker continua processando, e `aplicarRespostaGateway` (F03) ignora ingresso que não está `pending` e evento `cancelado`. Assim, R11 vale mesmo se a resposta chegar 1 ms depois do `COMMIT`.
- **Página aberta antes:** o formulário Cancelar envia só a ação (`POST /organizador/eventos/{id}/cancelar`, corpo vazio), sem versão nem token ligado ao estado do evento. Uma página carregada antes das últimas compras cancela normalmente, e o `UPDATE` pega todos os ingressos existentes no momento do `COMMIT` (as compras posteriores à trava ficam esperando e depois recebem `evento_indisponivel`).
- **Bloqueios em evento cancelado** (na edição e publicação da F02): verificados **depois** da posse (404 antes) e **antes** da validação do formulário.

## `cancelarEvento(organizadorId, eventoId)`, passo a passo

1. `buscarEventoDoOrganizador(pool, organizadorId, eventoId)`: se `null` → `'nao_encontrado'`.
2. `comEventoTravado(eventoId, async (tx, evento) => …)`:
   1. `evento.status === 'cancelado'` → `'ja_cancelado'`.
   2. `evento.status === 'rascunho'` → `'rascunho'`.
   3. `UPDATE eventos SET status = 'cancelado', cancelado_em = now() WHERE id = $1`.
   4. `UPDATE ingressos SET status = 'refunded', atualizado_em = now() WHERE evento_id = $1 AND status = 'confirmed'`.
   5. `UPDATE ingressos SET status = 'cancelled', atualizado_em = now() WHERE evento_id = $1 AND status = 'pending'`.
   6. → `'cancelado'`.
3. `COMMIT` (feito por `comEventoTravado`).

## Rotas e respostas

`POST /organizador/eventos/{id}/cancelar` (`requireOrganizador` + `eventoDoOrganizadorOu404`):

| Resultado | Resposta |
|---|---|
| `cancelado` | 303 `Location: /organizador/eventos/{id}` |
| `nao_encontrado` | 404 `Evento não encontrado` (via `responderEventoNaoEncontrado`) |
| `ja_cancelado` | 409, página de gestão com `<p id="aviso">Evento já cancelado</p>` |
| `rascunho` | 409, página de gestão com `<p id="aviso">Só evento publicado pode ser cancelado</p>` |

Mudanças na F02 (evento `cancelado`):
- `atualizarEvento` devolve `{ ok: false, status: 409, erro: 'Evento cancelado não pode ser editado' }` sem validar nem gravar.
- `POST …/publicar` responde 409 com `Evento cancelado não pode ser publicado`.
- `paginaGestao`: no lugar de `<!-- secao:cancelar -->`, em evento publicado, `<form id="cancelar" method="post" action="/organizador/eventos/{id}/cancelar"><button>Cancelar evento</button></form>`. Em evento cancelado, não renderiza `form#editar`, `form#publicar` nem `form#cancelar`, e mostra `Status: Cancelado`. Em rascunho, não renderiza `form#cancelar`.

## Arquivos

| Arquivo | Ação | Conflito possível com F04 |
|---|---|---|
| `src/cancelamento/servico.ts` | cria: `cancelarEvento` | não |
| `src/cancelamento/rotas.ts` | cria: `rotasCancelamento` | não |
| `src/eventos/servico.ts` | modifica: bloqueio de cancelado em `atualizarEvento` e na publicação | não (a F04 não toca em `src/eventos`) |
| `src/eventos/gestao.ts` | modifica: seção cancelar e ocultação dos formulários | não |
| `src/eventos/rotas-organizador.ts` | modifica: 409 de publicar | não |
| `src/app.ts` | modifica: **uma linha** `await app.register(rotasCancelamento)` no bloco `// rotas das features` | **sim**: a F04 acrescenta `rotasApiParceiros` no mesmo bloco. Mantenha as duas linhas, em ordem de ID |
| `test/cancelamento/*.test.ts` | cria | não |
| `test/eventos/gestao.test.ts` | modifica: `F02-AC07` deixa de exigir o marcador `<!-- secao:cancelar -->`, que esta feature substitui | não |
| `docs/estado.json` | modifica a linha da F05 | **sim**: linha vizinha da F04. Mantenha as duas alterações |
| `README.md` | modifica: seção "Cancelamento" | baixo: a F04 mexe só na seção "API de parceiros" |
| `test/apoio*.ts` | não altera; helpers novos ficam em `test/cancelamento/` | não |

Conflito de comportamento, sem conflito de arquivo: a F04 responde `event_not_available` para evento cancelado usando `eventoVendavel` e `comprarIngresso`, que a F05 não altera. O cancelamento só muda o status do evento e dos ingressos; a API passa a refletir isso sem código novo. Depois do merge das duas, o contrato da F06 (X-F04-F05-01) prova a combinação.

A F05 **não altera** `src/ingressos/*` nem `src/api/*`. Se descobrir que a F03 não ignora resposta de evento cancelado, a correção vai para a spec da F03 no mesmo PR (AGENTS.md, regra 6).

## Interfaces providas

```ts
export type ResultadoCancelamento = 'cancelado' | 'nao_encontrado' | 'rascunho' | 'ja_cancelado';
export function cancelarEvento(organizadorId: string, eventoId: string): Promise<ResultadoCancelamento>;
export function rotasCancelamento(app: FastifyInstance): Promise<void>;
```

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
export function buscarEventoDoOrganizador(db: Consultavel, organizadorId: string, eventoId: string): Promise<Evento | null>; // de F02
export function comEventoTravado<T>(eventoId: string, fn: (tx: Tx, evento: Evento) => Promise<T>): Promise<T | null>; // de F02
export function eventoDoOrganizadorOu404(req: FastifyRequest, reply: FastifyReply): Promise<Evento | null>; // de F02
export function responderEventoNaoEncontrado(req: FastifyRequest, reply: FastifyReply): FastifyReply; // de F02
export function paginaGestao(evento: Evento, usuario: Usuario, aviso?: string, valores?: FormEvento): Promise<string>; // de F02
export function criarEventoTeste(organizadorId: string, dados?: Partial<Omit<Evento, 'id' | 'organizadorId'>>): Promise<Evento>; // de F02
export interface FormEvento { nome: string; iniciaEm: string; local: string; lotacao: string; preco: string } // de F02
export type ResultadoEdicao = { ok: true; evento: Evento } | { ok: false; status: 404 | 409 | 422; erro: string }; // de F02
export function atualizarEvento(organizadorId: string, eventoId: string, form: FormEvento): Promise<ResultadoEdicao>; // de F02
export type StatusIngresso = 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'refunded'; // de F03
export type CanalVenda = 'vitrine' | 'api'; // de F03
export interface Ingresso { id: string; eventoId: string; codigo: string; status: StatusIngresso; canal: CanalVenda; compradorId: string | null; compradorEmail: string; precoCentavos: number; checkInEm: Date | null } // de F03
export type Comprador = { canal: 'vitrine'; usuarioId: string; email: string } | { canal: 'api'; email: string }; // de F03
export type ResultadoCompra = { ok: true; ingresso: Ingresso } | { ok: false; motivo: 'cartao_invalido' | 'evento_indisponivel' | 'sold_out' }; // de F03
export function comprarIngresso(eventoId: string, comprador: Comprador, numeroCartao: string): Promise<ResultadoCompra>; // de F03
export function vagasDisponiveis(db: Consultavel, evento: Evento): Promise<number>; // de F03
export function buscarIngresso(db: Consultavel, ingressoId: string): Promise<Ingresso | null>; // de F03
export function aplicarRespostaGateway(ingressoId: string): Promise<'aplicada' | 'ignorada' | 'inexistente'>; // de F03
export function esperarStatusTeste(ingressoId: string, status: StatusIngresso, timeoutMs: number): Promise<void>; // de F03
export function iniciarWorkerGateway(intervaloMs?: number): () => Promise<void>; // de F03
```

## Testes (nos gates)

`F05-AC01` a `F05-AC09`, com o ID no nome. Destaques:
- `F05-AC03`: compra pendente, cancela e chama `aplicarRespostaGateway` direto → continua `cancelled`.
- `F05-AC05`: `vagasDisponiveis` do evento cancelado é 0.
- `F05-AC06`: busca a página de gestão (`inject`), faz 2 compras e então envia o `POST` do formulário extraído do HTML guardado.
- `F05-AC08`: 20 rodadas de 30 `comprarIngresso` + `aplicarRespostaGateway` + 1 `cancelarEvento`, simultâneos, sem `40P01`; ao final, 0 `pending`/`confirmed` no evento.
- `X-F03-F05-02`: 20 rodadas de compra pendente com `aplicarRespostaGateway` e `cancelarEvento` em `Promise.all` → status final ∈ {`refunded`, `cancelled`}.
