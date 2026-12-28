import type { FastifyInstance } from 'fastify';
import { requireOrganizador, usuarioAtual } from '../auth/guardas.js';
import { pool } from '../db.js';
import { eventoDoOrganizadorOu404, paginaGestao, responderEventoNaoEncontrado } from '../eventos/gestao.js';
import { buscarEventoDoOrganizador } from '../eventos/repositorio.js';
import { html } from '../web/http.js';
import { cancelarEvento } from './servico.js';

const RECUSAS = {
  ja_cancelado: 'Evento já cancelado',
  rascunho: 'Só evento publicado pode ser cancelado',
} as const;

export async function rotasCancelamento(app: FastifyInstance): Promise<void> {
  // O corpo é ignorado: uma página aberta antes das últimas compras cancela do mesmo jeito.
  app.post('/organizador/eventos/:id/cancelar', { preHandler: requireOrganizador }, async (req, reply) => {
    const evento = await eventoDoOrganizadorOu404(req, reply);
    if (!evento) return reply;

    const usuario = usuarioAtual(req)!;
    const resultado = await cancelarEvento(usuario.id, evento.id);
    if (resultado === 'cancelado') return reply.redirect(`/organizador/eventos/${evento.id}`, 303);

    // Relê o evento, que pode ter mudado enquanto a ação esperava a trava.
    const atual = resultado === 'nao_encontrado' ? null : await buscarEventoDoOrganizador(pool, usuario.id, evento.id);
    if (resultado === 'nao_encontrado' || !atual) return responderEventoNaoEncontrado(req, reply);
    return html(reply, 409, await paginaGestao(atual, usuario, RECUSAS[resultado]));
  });
}
