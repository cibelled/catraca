import type { FastifyInstance } from 'fastify';

export async function rotasSaude(app: FastifyInstance): Promise<void> {
  // O healthcheck chama esta rota a cada 2 s; sem isto ela encheria o log.
  app.get('/saude', { logLevel: 'warn' }, async () => ({ ok: true }));
}
