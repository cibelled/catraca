import type { FastifyInstance, FastifyRequest } from 'fastify';
import { usuarioAtual } from '../auth/guardas.js';
import { pool } from '../db.js';
import { formatarDataHora, formatarReais } from '../web/formatos.js';
import { html } from '../web/http.js';
import { esc, pagina } from '../web/layout.js';
import { responderEventoNaoEncontrado } from './gestao.js';
import { buscarEvento, eventoVendavel, listarEventosVendaveis } from './repositorio.js';
import type { Evento } from './tipos.js';

/** Numa única linha de HTML: os contratos fazem `grep` na linha do `data-evento`. */
function itemDaVitrine(evento: Evento): string {
  const item = `<article class="evento" data-evento="${evento.id}"><h2><a href="/eventos/${evento.id}">${esc(evento.nome)}</a></h2><p>${formatarDataHora(evento.iniciaEm)} — ${esc(evento.local)} — ${formatarReais(evento.precoCentavos)}</p></article>`;
  return item.replace(/\s+/g, ' ');
}

function paginaVitrine(req: FastifyRequest, eventos: Evento[]): string {
  return pagina({
    titulo: 'Catraca',
    usuario: usuarioAtual(req),
    corpo: eventos.length ? eventos.map(itemDaVitrine).join('\n') : '<p>Nenhum evento à venda</p>',
  });
}

function paginaEvento(req: FastifyRequest, evento: Evento): string {
  return pagina({
    titulo: evento.nome,
    usuario: usuarioAtual(req),
    corpo: `<p>Data: ${formatarDataHora(evento.iniciaEm)}</p>
    <p>Local: ${esc(evento.local)}</p>
    <p>Preço: ${formatarReais(evento.precoCentavos)}</p>`,
  });
}

export async function rotasPublicas(app: FastifyInstance): Promise<void> {
  app.get('/', async (req, reply) => html(reply, 200, paginaVitrine(req, await listarEventosVendaveis(pool))));

  app.get('/eventos/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const evento = await buscarEvento(pool, id);
    if (!evento || !eventoVendavel(evento)) return responderEventoNaoEncontrado(req, reply);
    return html(reply, 200, paginaEvento(req, evento));
  });
}
