import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { TicketApi } from '../../src/api/serializacao.js';
import { montarApp } from '../../src/app.js';
import { pool } from '../../src/db.js';
import { ROTULO_STATUS } from '../../src/ingressos/tipos.js';
import { iniciarWorkerGateway } from '../../src/ingressos/worker.js';
import { clienteNovo, criarEventoTeste, type Cliente } from '../apoio-eventos.js';
import { criarIngressoTeste, esperarStatusTeste } from '../apoio-ingressos.js';
import { APROVA, BASE, IDS_ESTRANHOS, LENTO_APROVA, LENTO_RECUSA, api, comprarApi, linha } from './apoio-api.js';

let app: FastifyInstance;
let org: Cliente;
let par: Cliente;
let pararWorker: () => Promise<void>;
beforeAll(async () => {
  app = await montarApp();
  org = await clienteNovo(app, 'organizador');
  par = await clienteNovo(app, 'participante');
  pararWorker = iniciarWorkerGateway(20);
});
afterAll(async () => {
  await pararWorker();
  await app.close();
});

const consultar = (id: string) => api(app, { url: `${BASE}/tickets/${id}` });

it('F04-AC07 a consulta acompanha o ingresso de pending a confirmed', async () => {
  const { id } = await criarEventoTeste(org.usuario.id);
  const { ticketId, code } = (await comprarApi(app, id, LENTO_APROVA)).json();
  const corpo = (status: string) =>
    `{"ticketId":"${ticketId}","code":"${code}","eventId":"${id}","status":"${status}","checkedIn":false}`;

  const antes = await consultar(ticketId);
  expect(linha(antes)).toBe(`${corpo('pending')} 200`);
  expect(antes.headers['content-type']).toBe('application/json; charset=utf-8');
  await esperarStatusTeste(ticketId, 'confirmed', 3000);
  expect(linha(await consultar(ticketId))).toBe(`${corpo('confirmed')} 200`);
});

it('F04-AC07 devolve os cinco status e checkedIn', async () => {
  const { id } = await criarEventoTeste(org.usuario.id);
  for (const status of ['pending', 'confirmed', 'declined', 'cancelled', 'refunded'] as const) {
    const ingresso = await criarIngressoTeste(id, status);
    expect((await consultar(ingresso)).json()).toMatchObject({ status, checkedIn: false });
  }
  const usado = await criarIngressoTeste(id, 'confirmed');
  await pool.query('UPDATE ingressos SET check_in_em = now() WHERE id = $1', [usado]);
  expect((await consultar(usado)).json()).toMatchObject({ status: 'confirmed', checkedIn: true });
});

it.each(['tkt_naoexiste000', ...IDS_ESTRANHOS])('F04-AC08 ingresso %s responde 404', async (id) => {
  expect(linha(await consultar(id))).toBe('{"error":"ticket_not_found"} 404');
});

it('X-F03-F04-02 a recusa do gateway chega na consulta e devolve a vaga', async () => {
  const { id } = await criarEventoTeste(org.usuario.id, { lotacao: 1 });
  const { ticketId } = (await comprarApi(app, id, LENTO_RECUSA)).json();
  await esperarStatusTeste(ticketId, 'declined', 3000);
  expect((await consultar(ticketId)).json()).toMatchObject({ status: 'declined' });
  expect((await comprarApi(app, id, APROVA)).statusCode).toBe(202);
});

it('X-F03-F04-03 ingresso da vitrine tem na API o mesmo código e status de Meus ingressos', async () => {
  const { id } = await criarEventoTeste(org.usuario.id);
  expect((await par.post(`/eventos/${id}/comprar`, { numeroCartao: APROVA })).statusCode).toBe(303);
  const { rows } = await pool.query<{ id: string }>('SELECT id FROM ingressos WHERE evento_id = $1', [id]);
  const ticketId = rows[0]!.id;
  await esperarStatusTeste(ticketId, 'confirmed', 3000);

  const ticket = (await consultar(ticketId)).json<TicketApi>();
  const pagina = (await par.get('/meus-ingressos')).body;
  const daPagina = new RegExp(
    `data-ingresso="${ticketId}".*<td class="status">([^<]*)</td><td class="codigo">([^<]*)</td>`,
  ).exec(pagina);
  expect(daPagina?.slice(1)).toEqual([ROTULO_STATUS[ticket.status], ticket.code]);
  expect(ticket).toMatchObject({ eventId: id, status: 'confirmed' });
});
