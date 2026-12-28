# Spec F02 — Eventos, vitrine e página de gestão

PRD: §6 F02. Wave W2. Consome: F01.

## Decisões técnicas

- **Datas:** o campo `iniciaEm` (`AAAA-MM-DDTHH:MM`, segundos opcionais) é interpretado em `America/Sao_Paulo` com offset fixo `-03:00`, porque o Brasil não tem horário de verão desde 2019: `new Date(valor + ':00-03:00')`. A exibição usa `Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo' })` no formato `dd/mm/aaaa HH:mm`.
- **Dinheiro:** guardado em centavos (`integer`). Na entrada, aceita `^\d+([.,]\d{1,2})?$`. Na saída, `formatarReais` monta `R$ 1.234,56` à mão, com espaço comum, sem `Intl` (que usaria U+00A0).
- **IDs estranhos:** o ID de evento válido casa com `^evt_[a-z0-9]{12}$`. Qualquer outro vira "não encontrado" sem consultar o banco. Em `montarApp`, a opção `rewriteUrl` troca por `__invalido__` todo segmento do caminho que `decodeURIComponent` não consegue decodificar (ex.: `%ZZ`), e `maxParamLength` passa a `maxHeaderSize` (de `node:http`, 16 KiB por padrão): o Node não aceita URL maior que isso. Assim nenhuma URL chega ao 400 nem ao 414 do roteador.
- **Trava:** `comEventoTravado` abre a transação (READ COMMITTED), faz `SELECT ... FROM eventos WHERE id = $1 FOR UPDATE` como **primeira** instrução e chama `fn(tx, evento)`. Se o evento não existe, faz `ROLLBACK` e devolve `null`. Edição e publicação usam essa função. Dentro de `fn`, toda consulta usa o `tx` recebido, **nunca o `pool`**: quem segura a trava não pode esperar uma segunda conexão, senão 30+ operações em fila na trava esgotam o pool e travam umas às outras. Leituras feitas antes da trava (posse, `evento_id` do ingresso) usam o `pool` e devolvem a conexão antes de chamar `comEventoTravado`.
- **Vagas:** `src/eventos/vagas.ts` contém `vagasOcupadas` devolvendo `0`, com um comentário `// F03 implementa o corpo`. A edição chama essa função **depois** da trava, numa consulta separada.
- **Página de gestão:** `paginaGestao` monta, em ordem, os dados do evento, o formulário `editar`, o formulário `publicar` (só em rascunho) e os marcadores `<!-- secao:cancelar -->`, `<!-- secao:checkin -->` e `<!-- secao:painel -->`, que F05 e F06 substituem.

## Arquivos

| Arquivo | Ação |
|---|---|
| `src/migracoes/002_eventos.sql` | cria |
| `src/eventos/tipos.ts` | cria: `StatusEvento`, `Evento` |
| `src/eventos/repositorio.ts` | cria: `buscarEvento`, `buscarEventoDoOrganizador`, `listarEventosVendaveis`, `listarEventosDoOrganizador`, `eventoVendavel` |
| `src/eventos/travas.ts` | cria: `comEventoTravado` |
| `src/eventos/vagas.ts` | cria: `vagasOcupadas` (corpo provisório) |
| `src/eventos/validacao.ts` | cria: `validarEvento(form, agora)` |
| `src/eventos/servico.ts` | cria: `criarEvento`, `atualizarEvento`, `publicarEvento` |
| `src/eventos/gestao.ts` | cria: `paginaGestao`, `eventoDoOrganizadorOu404`, `responderEventoNaoEncontrado` |
| `src/eventos/rotas-organizador.ts`, `src/eventos/rotas-publicas.ts` | cria |
| `src/eventos/rotas.ts` | cria: `rotasEventos`, que registra os dois arquivos acima |
| `src/web/formatos.ts` | cria: `formatarReais`, `formatarDataHora` |
| `src/web/http.ts` | cria: `campo` (campo de texto do formulário) e `html` (resposta HTML com status), que estavam dentro de `src/auth/rotas.ts` |
| `src/web/urls.ts` | cria: `trocarSegmentosInvalidos`, usada em `rewriteUrl` |
| `src/auth/rotas.ts` | modifica: importa `campo` e `html` de `src/web/http.ts` |
| `src/web/provisorias.ts` | modifica: remove `/` e `/organizador/eventos` |
| `src/app.ts` | modifica: `rewriteUrl`, `maxParamLength` e uma linha `rotasEventos` |
| `test/apoio-eventos.ts` | cria: `criarEventoTeste` |
| `test/eventos/*.test.ts` | cria |

## Banco

`002_eventos.sql`:

```sql
CREATE TABLE eventos (
  id text PRIMARY KEY,
  organizador_id text NOT NULL REFERENCES usuarios(id),
  nome text NOT NULL,
  inicia_em timestamptz NOT NULL,
  local text NOT NULL,
  lotacao integer NOT NULL CHECK (lotacao >= 1),
  preco_centavos integer NOT NULL CHECK (preco_centavos > 0),
  status text NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho','publicado','cancelado')),
  criado_em timestamptz NOT NULL DEFAULT now(),
  publicado_em timestamptz,
  cancelado_em timestamptz
);
CREATE INDEX eventos_organizador ON eventos (organizador_id);
CREATE INDEX eventos_vitrine ON eventos (status, inicia_em);
```

## Validação de criar e editar (ordem exata; só a primeira falha é exibida)

Na edição, `atualizarEvento` primeiro confere a posse (404) e trava o evento; só então valida. A F05 acrescenta, já com a trava e antes do passo 1, o 409 de evento cancelado.

1. `nome`, `local` ou `iniciaEm` vazios depois de `trim`, ou `iniciaEm` fora do formato → 422 `Preencha todos os campos`.
2. `iniciaEm` ≤ agora → 422 `Data de início deve estar no futuro`.
3. `lotacao` fora de `^\d+$`, < 1 ou > 2147483647 → 422 `Lotação deve ser um número inteiro maior ou igual a 1`.
4. `preco` fora de `^\d+([.,]\d{1,2})?$`, ou valor em centavos ≤ 0 ou > 2147483647 → 422 `Preço deve ser maior que zero`.
5. Só na edição, já com o evento travado: `lotacao < vagasOcupadas(tx, id)` → 422 `Lotação não pode ser menor que as vagas ocupadas`.

O 422 reexibe o formulário (criar) ou a página de gestão (editar) com os valores enviados e `<p id="aviso">`, sem gravar nada.

## Rotas

| Rota | Guarda | Comportamento |
|---|---|---|
| `GET /` | — | vitrine: `listarEventosVendaveis`, ordem `inicia_em`. Cada item é um `<article class="evento" data-evento="{id}">` com nome, data, local, `R$ X` e link `/eventos/{id}`, inteiro **numa única linha de HTML** (os contratos fazem `grep` na linha do `data-evento`). Sem eventos: `Nenhum evento à venda` |
| `GET /eventos/{id}` | — | evento vendável → 200 com os dados; senão → 404 com `Evento não encontrado` |
| `GET /organizador/eventos` | `requireOrganizador` | lista só os eventos do organizador logado (nome, data, `Status: …`, link `Gerenciar`) e o link `Novo evento` |
| `GET /organizador/eventos/novo` | `requireOrganizador` | formulário |
| `POST /organizador/eventos` | `requireOrganizador` | valida, insere com `status='rascunho'` e `novoId('evt')`, e responde 303 `Location: /organizador/eventos/{id}` |
| `GET /organizador/eventos/{id}` | `requireOrganizador` + `eventoDoOrganizadorOu404` | 200 com `paginaGestao` |
| `POST /organizador/eventos/{id}` | idem | `atualizarEvento` sob `comEventoTravado`; sucesso → 303 para a página de gestão |
| `POST /organizador/eventos/{id}/publicar` | idem | sob `comEventoTravado`: `rascunho` → `publicado` (`publicado_em = now()`) e 303; já publicado → 409 `Evento já publicado` |

Página de gestão (marcadores do PRD §3): `<h1>{nome}</h1>`, `<p data-campo="status">Status: Rascunho|Publicado|Cancelado</p>`, `<p data-campo="data">Data: dd/mm/aaaa HH:mm</p>`, `<p data-campo="local">Local: …</p>`, `<p data-campo="lotacao">Lotação: N</p>`, `<p data-campo="preco">Preço: R$ X</p>`, `<form id="editar" method="post" action="/organizador/eventos/{id}">` e, em rascunho, `<form id="publicar" method="post" action="/organizador/eventos/{id}/publicar">`.

`eventoDoOrganizadorOu404` lê `req.params.id`. Se o formato é inválido, o evento não existe ou `organizador_id` não é o do usuário logado, chama `responderEventoNaoEncontrado` (404, `pagina` com `<h1>Evento não encontrado</h1>` e `<p id="aviso">Evento não encontrado</p>`, sem nada do evento) e devolve `null`.

## Interfaces providas

```ts
export type StatusEvento = 'rascunho' | 'publicado' | 'cancelado';
export interface Evento { id: string; organizadorId: string; nome: string; iniciaEm: Date; local: string; lotacao: number; precoCentavos: number; status: StatusEvento }
export function buscarEvento(db: Consultavel, eventoId: string): Promise<Evento | null>;
export function buscarEventoDoOrganizador(db: Consultavel, organizadorId: string, eventoId: string): Promise<Evento | null>;
export function eventoVendavel(evento: Evento): boolean;
export function listarEventosVendaveis(db: Consultavel): Promise<Evento[]>;
export function comEventoTravado<T>(eventoId: string, fn: (tx: Tx, evento: Evento) => Promise<T>): Promise<T | null>;
export function vagasOcupadas(db: Consultavel, eventoId: string): Promise<number>;
export function eventoDoOrganizadorOu404(req: FastifyRequest, reply: FastifyReply): Promise<Evento | null>;
export function responderEventoNaoEncontrado(req: FastifyRequest, reply: FastifyReply): FastifyReply;
export function paginaGestao(evento: Evento, usuario: Usuario, aviso?: string, valores?: FormEvento): Promise<string>;
export function formatarReais(centavos: number): string;
export function formatarDataHora(data: Date): string;
export function criarEventoTeste(organizadorId: string, dados?: Partial<Omit<Evento, 'id' | 'organizadorId'>>): Promise<Evento>;
export interface FormEvento { nome: string; iniciaEm: string; local: string; lotacao: string; preco: string }
export type ResultadoEdicao = { ok: true; evento: Evento } | { ok: false; status: 404 | 409 | 422; erro: string };
export function atualizarEvento(organizadorId: string, eventoId: string, form: FormEvento): Promise<ResultadoEdicao>;
```

- `paginaGestao` preenche o formulário `editar` com `valores`, quando informado (o 422 da edição passa o que foi enviado); sem ele, com os dados do evento. As linhas `data-campo` mostram sempre os dados gravados.
- `atualizarEvento` confere a posse, trava o evento, valida na ordem da seção "Validação" e grava. Devolve `404 'Evento não encontrado'` para evento alheio ou inexistente. O status 409 fica reservado para a F05 (evento cancelado).
- `buscarEvento` e `buscarEventoDoOrganizador` devolvem `null` para ID em formato inválido, sem consultar o banco.
- `eventoVendavel(e)` é `e.status === 'publicado'`. `listarEventosVendaveis` usa o mesmo filtro em SQL.
- `criarEventoTeste` tem como padrão: data em +30 dias, lotação 5, preço 1000 e `status 'publicado'`.

## Interfaces consumidas

```ts
export type Consultavel = Pool | PoolClient; // de F01
export type Tx = PoolClient; // de F01
export const pool: Pool; // de F01
export function transacao<T>(fn: (tx: Tx) => Promise<T>): Promise<T>; // de F01
export type Papel = 'organizador' | 'participante'; // de F01
export interface Usuario { id: string; nome: string; email: string; papel: Papel } // de F01
export function usuarioAtual(req: FastifyRequest): Usuario | null; // de F01
export function requireOrganizador(req: FastifyRequest, reply: FastifyReply): Promise<void>; // de F01
export function esc(valor: unknown): string; // de F01
export function pagina(opcoes: { titulo: string; usuario: Usuario | null; corpo: string; aviso?: string }): string; // de F01
export function novoId(prefixo: 'usr' | 'evt' | 'tkt' | 'ses'): string; // de F01
export function montarApp(): Promise<FastifyInstance>; // de F01
export function criarUsuarioTeste(papel: Papel): Promise<Usuario & { senha: string }>; // de F01
export function cookieDe(app: FastifyInstance, email: string, senha: string): Promise<string>; // de F01
```

## Testes (nos gates)

`F02-AC01` a `F02-AC11`, com o ID no nome. Destaques:
- `F02-AC06` usa `vi.mock('../../src/eventos/vagas')` para que `vagasOcupadas` devolva 2.
- `F02-AC09` cobre os ids estranhos, incluindo `%ZZ` (via `app.inject({ url: '/organizador/eventos/%ZZ' })`).
- Teste de trava: duas edições simultâneas do mesmo evento terminam ambas sem erro, e a segunda vê o resultado da primeira.

## Riscos

- F03 troca o corpo de `vagasOcupadas` sem mudar a assinatura.
- F05 e F06 editam `gestao.ts` nos marcadores; F05 também edita `servico.ts`.
