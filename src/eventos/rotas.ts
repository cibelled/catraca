import type { FastifyInstance } from 'fastify';
import { rotasOrganizador } from './rotas-organizador.js';
import { rotasPublicas } from './rotas-publicas.js';

export async function rotasEventos(app: FastifyInstance): Promise<void> {
  await app.register(rotasPublicas);
  await app.register(rotasOrganizador);
}
