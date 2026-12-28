import type { FastifyInstance } from 'fastify';
import { requireOrganizador, usuarioAtual } from '../auth/guardas.js';
import { pool } from '../db.js';
import { eventoDoOrganizadorOu404, paginaGestao, responderEventoNaoEncontrado } from '../eventos/gestao.js';
import { buscarEventoDoOrganizador } from '../eventos/repositorio.js';
import { campo, html } from '../web/http.js';
import { fazerCheckin } from './servico.js';

export async function rotasCheckin(app: FastifyInstance): Promise<void> {
  // Toda mensagem do R10 responde 200: é o resultado da conferência, não um erro da requisição.
  app.post('/organizador/eventos/:id/checkin', { preHandler: requireOrganizador }, async (req, reply) => {
    const evento = await eventoDoOrganizadorOu404(req, reply);
    if (!evento) return reply;

    const usuario = usuarioAtual(req)!;
    const mensagem = await fazerCheckin(evento.id, campo(req, 'codigo'));

    // Relê o evento, que pode ter mudado enquanto o check-in esperava a trava.
    const atual = await buscarEventoDoOrganizador(pool, usuario.id, evento.id);
    if (!atual) return responderEventoNaoEncontrado(req, reply);
    return html(reply, 200, await paginaGestao(atual, usuario, mensagem));
  });
}
