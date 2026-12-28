import type { FastifyInstance } from 'fastify';
import { chaveConfere } from './chave.js';

/** Registre com `prefix: '/api/partner'`: hooks e handlers daqui valem só nesse escopo. */
export async function rotasApiParceiros(app: FastifyInstance): Promise<void> {
  // onRequest roda antes de ler o corpo, e também antes do 404 do escopo: sem chave, nada além do 401.
  app.addHook('onRequest', async (req, reply) => {
    if (!chaveConfere(req.headers['x-api-key'])) return reply.code(401).send({ error: 'unauthorized' });
  });

  app.setNotFoundHandler(async (_req, reply) => reply.code(404).send({ error: 'not_found' }));
}
