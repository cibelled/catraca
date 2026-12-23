import type { FastifyInstance } from 'fastify';
import { requireOrganizador, requireParticipante, usuarioAtual } from '../auth/guardas.js';
import { pagina } from './layout.js';

/** Páginas que a F02 (`/`, `/organizador/eventos`) e a F03 (`/meus-ingressos`) substituem. */
export async function rotasProvisorias(app: FastifyInstance): Promise<void> {
  app.get('/', async (req, reply) =>
    reply
      .type('text/html; charset=utf-8')
      .send(pagina({ titulo: 'Catraca', usuario: usuarioAtual(req), corpo: '<p>Vitrine em breve</p>' })),
  );

  app.get('/meus-ingressos', { preHandler: requireParticipante }, async (req, reply) =>
    reply
      .type('text/html; charset=utf-8')
      .send(pagina({ titulo: 'Meus ingressos', usuario: usuarioAtual(req), corpo: '<p>Nenhum ingresso</p>' })),
  );

  app.get('/organizador/eventos', { preHandler: requireOrganizador }, async (req, reply) =>
    reply
      .type('text/html; charset=utf-8')
      .send(pagina({ titulo: 'Seus eventos', usuario: usuarioAtual(req), corpo: '' })),
  );
}
