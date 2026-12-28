import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { montarApp } from '../../src/app.js';
import { APROVA, BASE, EMAIL, api, comprarApi, linha, urlDeCompra } from './apoio-api.js';

let app: FastifyInstance;
beforeAll(async () => {
  app = await montarApp();
});
afterAll(() => app.close());

const TAMANHOS = [2049, 15_000];

it.each(TAMANHOS)('F04-AC02 id de %i caracteres sem chave responde 401', async (n) => {
  const id = 'x'.repeat(n);
  const payload = { buyerEmail: EMAIL, cardNumber: APROVA };
  expect(linha(await app.inject(`${BASE}/tickets/${id}`))).toBe('{"error":"unauthorized"} 401');
  expect(linha(await app.inject({ method: 'POST', url: urlDeCompra(id), payload }))).toBe(
    '{"error":"unauthorized"} 401',
  );
});

it.each(TAMANHOS)('F04-AC05 id de evento com %i caracteres responde 404', async (n) => {
  expect(linha(await comprarApi(app, 'x'.repeat(n), APROVA))).toBe('{"error":"event_not_available"} 404');
});

it.each(TAMANHOS)('F04-AC08 id de ingresso com %i caracteres responde 404', async (n) => {
  expect(linha(await api(app, { url: `${BASE}/tickets/${'x'.repeat(n)}` }))).toBe('{"error":"ticket_not_found"} 404');
});

it.each(TAMANHOS)('F02-AC09 página de evento com id de %i caracteres responde 404 em HTML', async (n) => {
  const resposta = await app.inject(`/eventos/${'x'.repeat(n)}`);
  expect(resposta.statusCode).toBe(404);
  expect(resposta.body).toContain('Evento não encontrado');
});
