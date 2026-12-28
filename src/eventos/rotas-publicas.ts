import type { FastifyInstance, FastifyRequest } from 'fastify';
import { usuarioAtual } from '../auth/guardas.js';
import { pool } from '../db.js';
import { formatarDataHora, formatarReais } from '../web/formatos.js';
import { html } from '../web/http.js';
import { esc, pagina } from '../web/layout.js';
import { responderEventoNaoEncontrado } from './gestao.js';
import { buscarEvento, eventoVendavel, listarEventosVendaveis } from './repositorio.js';
import type { Evento } from './tipos.js';
import { vagasDisponiveis } from './vagas.js';

const ESGOTADO = '<p class="esgotado">Ingressos esgotados</p>';

/** Numa única linha de HTML: os contratos fazem `grep` na linha do `data-evento`. */
function itemDaVitrine(evento: Evento, disponiveis: number): string {
  const item = `<article class="evento" data-evento="${evento.id}"><h2><a href="/eventos/${evento.id}">${esc(evento.nome)}</a></h2><p>${formatarDataHora(evento.iniciaEm)} — ${esc(evento.local)} — ${formatarReais(evento.precoCentavos)}</p>${disponiveis > 0 ? '' : ESGOTADO}</article>`;
  return item.replace(/\s+/g, ' ');
}

async function paginaVitrine(req: FastifyRequest): Promise<string> {
  const itens: string[] = [];
  // Um evento por vez: em paralelo, a vitrine tomaria o pool inteiro.
  for (const evento of await listarEventosVendaveis(pool)) {
    itens.push(itemDaVitrine(evento, await vagasDisponiveis(pool, evento)));
  }
  return pagina({
    titulo: 'Catraca',
    usuario: usuarioAtual(req),
    corpo: itens.length ? itens.join('\n') : '<p>Nenhum evento à venda</p>',
  });
}

function formularioComprar(evento: Evento): string {
  return `<form id="comprar" method="post" action="/eventos/${evento.id}/comprar">
      <label>Número do cartão <input name="numeroCartao" inputmode="numeric" autocomplete="off"></label>
      <button>Comprar</button>
    </form>`;
}

/** Página pública do evento, com o formulário de compra enquanto houver vaga. */
export function paginaEvento(req: FastifyRequest, evento: Evento, disponiveis: number, aviso?: string): string {
  return pagina({
    titulo: evento.nome,
    usuario: usuarioAtual(req),
    aviso,
    corpo: `<p>Data: ${formatarDataHora(evento.iniciaEm)}</p>
    <p>Local: ${esc(evento.local)}</p>
    <p>Preço: ${formatarReais(evento.precoCentavos)}</p>
    ${disponiveis > 0 ? formularioComprar(evento) : ESGOTADO}`,
  });
}

export async function rotasPublicas(app: FastifyInstance): Promise<void> {
  app.get('/', async (req, reply) => html(reply, 200, await paginaVitrine(req)));

  app.get('/eventos/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const evento = await buscarEvento(pool, id);
    if (!evento || !eventoVendavel(evento)) return responderEventoNaoEncontrado(req, reply);
    return html(reply, 200, paginaEvento(req, evento, await vagasDisponiveis(pool, evento)));
  });
}
