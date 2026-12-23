import Fastify, { type FastifyInstance } from 'fastify';
import { rotasSaude } from './saude.js';

export async function montarApp(): Promise<FastifyInstance> {
  const app = Fastify();
  await app.register(rotasSaude);
  return app;
}
