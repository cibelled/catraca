import type { FastifyError, FastifyInstance } from 'fastify';
import { pool } from '../db.js';
import { listarEventosVendaveis } from '../eventos/repositorio.js';
import { vagasDisponiveis } from '../eventos/vagas.js';
import { chaveConfere } from './chave.js';
import { eventoParaApi, type EventoApi } from './serializacao.js';

/** Registre com `prefix: '/api/partner'`: hooks e handlers daqui valem só nesse escopo. */
export async function rotasApiParceiros(app: FastifyInstance): Promise<void> {
  // onRequest roda antes de ler o corpo, e também antes do 404 do escopo: sem chave, nada além do 401.
  app.addHook('onRequest', async (req, reply) => {
    if (!chaveConfere(req.headers['x-api-key'])) return reply.code(401).send({ error: 'unauthorized' });
  });

  // O corpo chega cru, de qualquer tipo, e a rota de compra o interpreta: o Fastify responderia 400 ou 415.
  app.removeAllContentTypeParsers();
  app.addContentTypeParser('*', { parseAs: 'string' }, (_req, corpo, done) => done(null, corpo));

  app.setErrorHandler<FastifyError>(async (erro, req, reply) => {
    if ([400, 413, 415].includes(erro.statusCode ?? 0)) return reply.code(422).send({ error: 'invalid_request' });
    // Só a mensagem: os outros campos de um erro do Postgres trazem valores da linha.
    req.log.error(erro.message);
    return reply.code(500).send({ error: 'internal_error' });
  });

  app.setNotFoundHandler(async (_req, reply) => reply.code(404).send({ error: 'not_found' }));

  app.get('/events', async () => {
    const eventos: EventoApi[] = [];
    // Um evento por vez, como na vitrine: em paralelo, a listagem tomaria o pool inteiro.
    for (const evento of await listarEventosVendaveis(pool)) {
      eventos.push(eventoParaApi(evento, await vagasDisponiveis(pool, evento)));
    }
    return eventos;
  });
}
