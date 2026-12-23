import type { FastifyInstance } from 'fastify';
import { requireParticipante, usuarioAtual } from '../auth/guardas.js';
import { pagina } from './layout.js';

/** Página que a F03 substitui. */
export async function rotasProvisorias(app: FastifyInstance): Promise<void> {
  app.get('/meus-ingressos', { preHandler: requireParticipante }, async (req, reply) =>
    reply
      .type('text/html; charset=utf-8')
      .send(pagina({ titulo: 'Meus ingressos', usuario: usuarioAtual(req), corpo: '<p>Nenhum ingresso</p>' })),
  );
}
