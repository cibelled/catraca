import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { isoComOffset, type EventoApi } from '../../src/api/serializacao.js';
import { montarApp } from '../../src/app.js';
import { FORM_VALIDO, clienteNovo, criarEventoTeste, type Cliente } from '../apoio-eventos.js';
import { criarIngressoTeste } from '../apoio-ingressos.js';
import { BASE, api } from './apoio-api.js';

let app: FastifyInstance;
let org: Cliente;
beforeAll(async () => {
  app = await montarApp();
  org = await clienteNovo(app, 'organizador');
});
afterAll(() => app.close());

async function listar(): Promise<EventoApi[]> {
  const resposta = await api(app, { url: `${BASE}/events` });
  expect(resposta.statusCode).toBe(200);
  expect(resposta.headers['content-type']).toBe('application/json; charset=utf-8');
  return resposta.json();
}
const naLista = async (id: string) => (await listar()).find((evento) => evento.id === id);

it('F04-AC01 cada item tem exatamente os campos do contrato, com as vagas de R05', async () => {
  const iniciaEm = new Date('2099-12-06T00:00:00.000Z');
  const { id, nome } = await criarEventoTeste(org.usuario.id, { iniciaEm, lotacao: 5, precoCentavos: 12345 });
  for (const status of ['pending', 'confirmed', 'declined', 'cancelled', 'refunded'] as const) {
    await criarIngressoTeste(id, status);
  }
  expect(JSON.stringify(await naLista(id))).toBe(
    `{"id":"${id}","name":"${nome}","startsAt":"2099-12-05T21:00:00-03:00","priceCents":12345,"availableSeats":3}`,
  );
});

it('F04-AC01 só entram eventos publicados, em ordem de início', async () => {
  const em = (ano: number) => ({ iniciaEm: new Date(`${ano}-01-01T12:00:00Z`) });
  const depois = await criarEventoTeste(org.usuario.id, em(2098));
  const antes = await criarEventoTeste(org.usuario.id, em(2097));
  const rascunho = await criarEventoTeste(org.usuario.id, { status: 'rascunho' });
  const cancelado = await criarEventoTeste(org.usuario.id, { status: 'cancelado' });
  const ids = (await listar()).map((evento) => evento.id);
  expect(ids.filter((id) => id === antes.id || id === depois.id)).toEqual([antes.id, depois.id]);
  expect(ids).not.toContain(rascunho.id);
  expect(ids).not.toContain(cancelado.id);
});

it('F04-AC01 isoComOffset usa o dia de São Paulo e descarta os milissegundos', () => {
  expect(isoComOffset(new Date('2027-01-01T02:59:59.999Z'))).toBe('2026-12-31T23:59:59-03:00');
  expect(isoComOffset(new Date('2026-12-06T00:00:00Z'))).toBe('2026-12-05T21:00:00-03:00');
});

it('X-F02-F04-01 publicação e preço da página de gestão chegam na listagem', async () => {
  const criado = await org.post('/organizador/eventos', FORM_VALIDO);
  const gestao = criado.headers.location!;
  const id = gestao.split('/').pop()!;
  expect(await naLista(id)).toBeUndefined();

  expect((await org.post(`${gestao}/publicar`)).statusCode).toBe(303);
  expect(await naLista(id)).toMatchObject({
    startsAt: `${FORM_VALIDO.iniciaEm}:00-03:00`,
    priceCents: 10000,
    availableSeats: 2,
  });

  expect((await org.post(gestao, { ...FORM_VALIDO, preco: '150,00' })).statusCode).toBe(303);
  expect(await naLista(id)).toMatchObject({ priceCents: 15000 });
});
