import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { EventoApi, TicketApi } from '../../src/api/serializacao.js';
import { montarApp } from '../../src/app.js';
import { pool } from '../../src/db.js';
import { iniciarWorkerGateway } from '../../src/ingressos/worker.js';
import { APROVA, BASE, LENTO_APROVA, LENTO_RECUSA, api, comprarApi, linha } from '../api/apoio-api.js';
import { avisoDe, clienteNovo, criarEventoTeste, dataEmDias, type Cliente } from '../apoio-eventos.js';
import { esperarStatusTeste } from '../apoio-ingressos.js';
import { painelDe } from './apoio-checkin.js';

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

const PRAZO_MS = 3000;
const gestao = (id: string) => `/organizador/eventos/${id}`;
const painel = async (id: string) => painelDe((await org.get(gestao(id))).body);
const checkin = async (id: string, codigo: string) => avisoDe(await org.post(`${gestao(id)}/checkin`, { codigo }));
const ticket = async (id: string) => (await api(app, { url: `${BASE}/tickets/${id}` })).json<TicketApi>();

/** Compra pela API e espera o gateway responder. */
async function comprado(eventoId: string, cartao = APROVA, status: 'confirmed' | 'declined' = 'confirmed') {
  const resposta = await comprarApi(app, eventoId, cartao);
  expect(resposta.statusCode).toBe(202);
  const { ticketId, code } = resposta.json<{ ticketId: string; code: string }>();
  await esperarStatusTeste(ticketId, status, PRAZO_MS);
  return { ticketId, code };
}

/** Compra pela API que continua pendente durante o teste inteiro, por mais lenta que esteja a máquina. */
async function pendenteNaApi(eventoId: string) {
  const resposta = await comprarApi(app, eventoId, LENTO_APROVA);
  expect(resposta.statusCode).toBe(202);
  const compra = resposta.json<{ ticketId: string; code: string }>();
  await pool.query(`UPDATE respostas_gateway SET responder_em = now() + interval '1 hour' WHERE ingresso_id = $1`, [
    compra.ticketId,
  ]);
  return compra;
}

/** Linhas de Meus ingressos do evento, como rótulo e código. */
async function meusIngressos(nomeDoEvento: string) {
  const { body } = await par.get('/meus-ingressos');
  return body
    .split('\n')
    .filter((l) => l.includes(`<td class="evento">${nomeDoEvento}</td>`))
    .map((l) => /class="status">([^<]*)<.*class="codigo">([^<]*)</.exec(l)!.slice(1) as [string, string]);
}

it('X-F03-F06-01 cenário do passo 9: a receita usa o preço de cada compra', async () => {
  const evento = await criarEventoTeste(org.usuario.id, { lotacao: 2, precoCentavos: 10_000 });
  const { id, nome } = evento;
  expect((await par.post(`/eventos/${id}/comprar`, { numeroCartao: APROVA })).statusCode).toBe(303);
  await comprado(id, LENTO_RECUSA, 'declined');
  await comprado(id);

  const form = { nome, iniciaEm: dataEmDias(30), local: evento.local, preco: '150,00' };
  const reducao = await org.post(gestao(id), { ...form, lotacao: '1' });
  expect(reducao.statusCode).toBe(422);
  expect(painelDe(reducao.body)).toContain('confirmados=2');
  expect((await org.post(gestao(id), { ...form, lotacao: '3' })).statusCode).toBe(303);
  await comprado(id);

  expect(await painel(id)).toBe('confirmados=3 pendentes=0 checkins=0 vagas=0 receita=R$ 350,00 estornados=0');
});

it('X-F03-F06-02 o código de Meus ingressos entra se confirmado e não entra se recusado', async () => {
  const { id, nome } = await criarEventoTeste(org.usuario.id);
  for (const numeroCartao of [APROVA, '4000000000000002']) {
    expect((await par.post(`/eventos/${id}/comprar`, { numeroCartao })).statusCode).toBe(303);
  }
  await expect
    .poll(async () => (await meusIngressos(nome)).map(([rotulo]) => rotulo).sort(), { timeout: PRAZO_MS })
    .toEqual(['confirmado', 'recusado']);
  const codigos = Object.fromEntries(await meusIngressos(nome)) as Record<string, string>;
  expect(await checkin(id, codigos.confirmado!)).toBe('Entrada liberada');
  expect(await checkin(id, codigos.recusado!)).toBe('Ingresso não confirmado');
});

it('X-F04-F06-01 o código da compra pela API entra, e a consulta mostra checkedIn true', async () => {
  const { id } = await criarEventoTeste(org.usuario.id);
  const { ticketId, code } = await comprado(id);
  expect((await ticket(ticketId)).checkedIn).toBe(false);
  expect(await checkin(id, code)).toBe('Entrada liberada');
  expect(await ticket(ticketId)).toMatchObject({ status: 'confirmed', checkedIn: true });
});

it('X-F04-F06-02 depois da rajada do passo 15, o painel mostra a lotação vendida', async () => {
  const { id } = await criarEventoTeste(org.usuario.id, { lotacao: 5, precoCentavos: 1000 });
  const respostas = await Promise.all(Array.from({ length: 30 }, () => comprarApi(app, id, APROVA)));
  expect(respostas.filter((r) => r.statusCode === 202)).toHaveLength(5);
  expect(respostas.filter((r) => r.statusCode === 409)).toHaveLength(25);
  await expect
    .poll(() => painel(id), { timeout: PRAZO_MS })
    .toBe('confirmados=5 pendentes=0 checkins=0 vagas=0 receita=R$ 50,00 estornados=0');
});

it('X-F05-F06-01 cenário dos passos 12 a 14: check-in e painel do evento cancelado', async () => {
  const { id } = await criarEventoTeste(org.usuario.id, { lotacao: 5, precoCentavos: 5000 });
  const pendente = await pendenteNaApi(id);
  const confirmado = await comprado(id);
  expect((await org.post(`${gestao(id)}/cancelar`)).statusCode).toBe(303);

  expect(await checkin(id, confirmado.code)).toBe('Evento cancelado');
  expect(await checkin(id, pendente.code)).toBe('Evento cancelado');
  expect((await ticket(pendente.ticketId)).status).toBe('cancelled');
  expect(await painel(id)).toBe('confirmados=0 pendentes=0 checkins=0 vagas=0 receita=R$ 0,00 estornados=1');
});

it('X-F05-F06-02 check-in feito antes do cancelamento sai da conta de Check-ins', async () => {
  const { id } = await criarEventoTeste(org.usuario.id, { lotacao: 5, precoCentavos: 1000 });
  const { code } = await comprado(id);
  expect(await checkin(id, code)).toBe('Entrada liberada');
  expect(await painel(id)).toBe('confirmados=1 pendentes=0 checkins=1 vagas=4 receita=R$ 10,00 estornados=0');
  expect((await org.post(`${gestao(id)}/cancelar`)).statusCode).toBe(303);
  expect(await painel(id)).toBe('confirmados=0 pendentes=0 checkins=0 vagas=0 receita=R$ 0,00 estornados=1');
});

it('X-F04-F05-01 cancelar pela página de gestão tira o evento da API e muda os ingressos na consulta', async () => {
  const { id } = await criarEventoTeste(org.usuario.id, { lotacao: 5 });
  const confirmado = await comprado(id);
  const pendente = await pendenteNaApi(id);
  const naListagem = async () =>
    (await api(app, { url: `${BASE}/events` })).json<EventoApi[]>().find((evento) => evento.id === id);
  expect((await naListagem())?.availableSeats).toBe(3);

  expect((await org.post(`${gestao(id)}/cancelar`)).statusCode).toBe(303);

  expect(await naListagem()).toBeUndefined();
  expect(linha(await comprarApi(app, id, APROVA))).toBe('{"error":"event_not_available"} 404');
  expect((await ticket(confirmado.ticketId)).status).toBe('refunded');
  expect((await ticket(pendente.ticketId)).status).toBe('cancelled');
});
