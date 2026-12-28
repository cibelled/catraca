import type { FastifyError, FastifyInstance, FastifyRequest } from 'fastify';
import { pool } from '../db.js';
import { idDeEventoValido, listarEventosVendaveis } from '../eventos/repositorio.js';
import { vagasDisponiveis } from '../eventos/vagas.js';
import { cartaoValido, comprarIngresso } from '../ingressos/compra.js';
import { buscarIngresso } from '../ingressos/repositorio.js';
import { chaveConfere } from './chave.js';
import { eventoParaApi, ingressoParaApi, type EventoApi } from './serializacao.js';

interface PedidoDeCompra {
  buyerEmail: string;
  cardNumber: string;
}

function emailValido(email: unknown): email is string {
  // U+0000 passa na regex, mas o Postgres não o aceita.
  return (
    typeof email === 'string' &&
    email.length <= 254 &&
    !email.includes('\0') &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  );
}

/** Interpreta o corpo cru da compra; `null` para qualquer corpo inválido. */
function lerPedido(req: FastifyRequest): PedidoDeCompra | null {
  if (!/^application\/json\s*(;|$)/i.test(req.headers['content-type'] ?? '')) return null;
  if (typeof req.body !== 'string') return null;
  let corpo: unknown;
  try {
    corpo = JSON.parse(req.body);
  } catch {
    // O erro é descartado de propósito: a mensagem dele cita trechos do corpo, inclusive o cartão.
    return null;
  }
  if (typeof corpo !== 'object' || corpo === null || Array.isArray(corpo)) return null;
  const { buyerEmail, cardNumber } = corpo as Record<string, unknown>;
  return emailValido(buyerEmail) && cartaoValido(cardNumber) ? { buyerEmail, cardNumber } : null;
}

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

  app.post('/events/:eventId/purchases', async (req, reply) => {
    // O corpo é validado antes do evento: corpo inválido é 422 mesmo em evento inexistente.
    const pedido = lerPedido(req);
    if (!pedido) return reply.code(422).send({ error: 'invalid_request' });

    const { eventId } = req.params as { eventId: string };
    if (!idDeEventoValido(eventId)) return reply.code(404).send({ error: 'event_not_available' });

    const compra = await comprarIngresso(eventId, { canal: 'api', email: pedido.buyerEmail }, pedido.cardNumber);
    if (compra.ok) {
      const { id, codigo, status } = compra.ingresso;
      return reply.code(202).send({ ticketId: id, code: codigo, status });
    }
    switch (compra.motivo) {
      case 'cartao_invalido':
        return reply.code(422).send({ error: 'invalid_request' });
      case 'evento_indisponivel':
        return reply.code(404).send({ error: 'event_not_available' });
      case 'sold_out':
        return reply.code(409).send({ error: 'sold_out' });
    }
  });

  // De qualquer canal. `buscarIngresso` devolve null também para id fora do formato.
  app.get('/tickets/:ticketId', async (req, reply) => {
    const { ticketId } = req.params as { ticketId: string };
    const ingresso = await buscarIngresso(pool, ticketId);
    if (!ingresso) return reply.code(404).send({ error: 'ticket_not_found' });
    return ingressoParaApi(ingresso);
  });
}
