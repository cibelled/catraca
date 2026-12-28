import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { requireOrganizador, usuarioAtual } from '../auth/guardas.js';
import { pool } from '../db.js';
import { formatarDataHora } from '../web/formatos.js';
import { campo, html } from '../web/http.js';
import { esc, pagina } from '../web/layout.js';
import {
  ROTULO_STATUS,
  camposDoEvento,
  eventoDoOrganizadorOu404,
  paginaGestao,
  responderEventoNaoEncontrado,
} from './gestao.js';
import { buscarEvento, listarEventosDoOrganizador } from './repositorio.js';
import { atualizarEvento, criarEvento, publicarEvento } from './servico.js';
import type { Evento } from './tipos.js';
import type { FormEvento } from './validacao.js';

const FORM_VAZIO: FormEvento = { nome: '', iniciaEm: '', local: '', lotacao: '', preco: '' };

function lerForm(req: FastifyRequest): FormEvento {
  return {
    nome: campo(req, 'nome'),
    iniciaEm: campo(req, 'iniciaEm'),
    local: campo(req, 'local'),
    lotacao: campo(req, 'lotacao'),
    preco: campo(req, 'preco'),
  };
}

function paginaLista(req: FastifyRequest, eventos: Evento[]): string {
  const itens = eventos.map(
    (evento) =>
      `<li><strong>${esc(evento.nome)}</strong> — ${formatarDataHora(evento.iniciaEm)} — Status: ${ROTULO_STATUS[evento.status]} — <a href="/organizador/eventos/${evento.id}">Gerenciar</a></li>`,
  );
  return pagina({
    titulo: 'Seus eventos',
    usuario: usuarioAtual(req),
    corpo: `<p><a href="/organizador/eventos/novo">Novo evento</a></p>
    ${itens.length ? `<ul>\n${itens.join('\n')}\n</ul>` : '<p>Você ainda não criou eventos</p>'}`,
  });
}

function paginaNovo(req: FastifyRequest, valores = FORM_VAZIO, aviso?: string): string {
  return pagina({
    titulo: 'Novo evento',
    usuario: usuarioAtual(req),
    aviso,
    corpo: `<form method="post" action="/organizador/eventos">
      ${camposDoEvento(valores)}
      <button>Criar evento</button>
    </form>`,
  });
}

/** Página de gestão com o motivo da recusa. Relê o evento, que pode ter mudado enquanto a ação esperava a trava. */
async function responderRecusa(
  req: FastifyRequest,
  reply: FastifyReply,
  eventoId: string,
  recusa: { status: number; erro: string },
  valores?: FormEvento,
): Promise<FastifyReply> {
  const evento = recusa.status === 404 ? null : await buscarEvento(pool, eventoId);
  if (!evento) return responderEventoNaoEncontrado(req, reply);
  return html(reply, recusa.status, await paginaGestao(evento, usuarioAtual(req)!, recusa.erro, valores));
}

export async function rotasOrganizador(app: FastifyInstance): Promise<void> {
  // Vale para todas as rotas deste plugin; nas funções abaixo há sempre um organizador logado.
  app.addHook('preHandler', requireOrganizador);

  app.get('/organizador/eventos', async (req, reply) =>
    html(reply, 200, paginaLista(req, await listarEventosDoOrganizador(pool, usuarioAtual(req)!.id))),
  );

  app.get('/organizador/eventos/novo', async (req, reply) => html(reply, 200, paginaNovo(req)));

  app.post('/organizador/eventos', async (req, reply) => {
    const form = lerForm(req);
    const resultado = await criarEvento(usuarioAtual(req)!.id, form);
    if (!resultado.ok) return html(reply, resultado.status, paginaNovo(req, form, resultado.erro));
    return reply.redirect(`/organizador/eventos/${resultado.evento.id}`, 303);
  });

  app.get('/organizador/eventos/:id', async (req, reply) => {
    const evento = await eventoDoOrganizadorOu404(req, reply);
    if (!evento) return reply;
    return html(reply, 200, await paginaGestao(evento, usuarioAtual(req)!));
  });

  app.post('/organizador/eventos/:id', async (req, reply) => {
    const evento = await eventoDoOrganizadorOu404(req, reply);
    if (!evento) return reply;
    const form = lerForm(req);
    const resultado = await atualizarEvento(usuarioAtual(req)!.id, evento.id, form);
    if (!resultado.ok) return responderRecusa(req, reply, evento.id, resultado, form);
    return reply.redirect(`/organizador/eventos/${evento.id}`, 303);
  });

  app.post('/organizador/eventos/:id/publicar', async (req, reply) => {
    const evento = await eventoDoOrganizadorOu404(req, reply);
    if (!evento) return reply;
    const resultado = await publicarEvento(usuarioAtual(req)!.id, evento.id);
    if (!resultado.ok) return responderRecusa(req, reply, evento.id, resultado);
    return reply.redirect(`/organizador/eventos/${evento.id}`, 303);
  });
}
