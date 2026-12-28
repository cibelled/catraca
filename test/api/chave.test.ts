import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { montarApp } from '../../src/app.js';
import { APROVA, BASE, EMAIL, EVENTO_INEXISTENTE, api, linha, urlDeCompra } from './apoio-api.js';

let app: FastifyInstance;
beforeAll(async () => {
  app = await montarApp();
});
afterAll(() => app.close());
afterEach(() => vi.unstubAllEnvs());

const compra = {
  method: 'POST',
  url: urlDeCompra(EVENTO_INEXISTENTE),
  payload: JSON.stringify({ buyerEmail: EMAIL, cardNumber: APROVA }),
} as const;
const ROTAS = [
  { method: 'GET', url: `${BASE}/events` },
  { method: 'GET', url: `${BASE}/tickets/tkt_naoexiste000` },
  compra,
  { ...compra, payload: '{' },
  { method: 'GET', url: `${BASE}/nada` },
] as const;

it.each(ROTAS)('F04-AC02 $method $url sem chave ou com chave errada responde 401', async (rota) => {
  const json = { 'content-type': 'application/json' };
  for (const chave of [{}, { 'x-api-key': 'errada' }, { 'x-api-key': '' }, { 'x-api-key': 'chave-parceiro-deV' }]) {
    const resposta = await app.inject({ ...rota, headers: { ...json, ...chave } });
    expect(linha(resposta)).toBe('{"error":"unauthorized"} 401');
    expect(resposta.headers['content-type']).toBe('application/json; charset=utf-8');
  }
});

it('F04-AC02 com a chave, rota que não existe responde 404 em JSON', async () => {
  for (const url of [`${BASE}/nada`, `${BASE}/%ZZ`, BASE]) {
    expect(linha(await api(app, { url }))).toBe('{"error":"not_found"} 404');
  }
});

it('F04-AC02 a chave vem de CATRACA_CHAVE_PARCEIRO quando definida', async () => {
  vi.stubEnv('CATRACA_CHAVE_PARCEIRO', 'outra');
  const comChave = (chave: string) => app.inject({ url: `${BASE}/nada`, headers: { 'x-api-key': chave } });
  expect((await comChave('chave-parceiro-dev')).statusCode).toBe(401);
  expect((await comChave('outra')).statusCode).toBe(404);
});

it('F04-AC02 o escopo da API não muda as páginas HTML', async () => {
  expect((await app.inject('/')).statusCode).toBe(200);
  const pagina = await app.inject('/nada');
  expect(pagina.statusCode).toBe(404);
  expect(pagina.headers['content-type']).toBe('text/html; charset=utf-8');
});
