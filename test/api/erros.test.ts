import Fastify, { type FastifyInstance } from 'fastify';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { chaveParceiro } from '../../src/api/chave.js';
import { rotasApiParceiros } from '../../src/api/parceiros.js';
import { montarApp } from '../../src/app.js';
import { BASE, api, linha } from './apoio-api.js';

let app: FastifyInstance;
beforeAll(async () => {
  app = await montarApp();
});
afterAll(() => app.close());

it.each([
  ['application/json', '{'],
  ['application/json', ''],
  ['text/plain', '{}'],
  ['tipo invalido', '{}'],
  ['application/x-www-form-urlencoded', 'a=1'],
])('F04-AC04 corpo %s %j não vira 400 nem 415 do framework', async (tipo, payload) => {
  const resposta = await api(app, { method: 'POST', url: `${BASE}/nada`, headers: { 'content-type': tipo }, payload });
  expect(['{"error":"not_found"} 404', '{"error":"invalid_request"} 422']).toContain(linha(resposta));
});

it('F04-AC04 corpo acima do limite responde 422', async () => {
  const resposta = await api(app, {
    method: 'POST',
    url: `${BASE}/nada`,
    headers: { 'content-type': 'application/json' },
    payload: 'x'.repeat(1024 * 1024 + 1),
  });
  expect(linha(resposta)).toBe('{"error":"invalid_request"} 422');
});

it('erro inesperado responde 500 em JSON e loga só a mensagem', async () => {
  const linhas: string[] = [];
  const isolado = Fastify({ logger: { level: 'error', stream: { write: (texto: string) => void linhas.push(texto) } } });
  await isolado.register(
    async (escopo) => {
      await rotasApiParceiros(escopo);
      escopo.get('/falha', async () => {
        throw Object.assign(new Error('falhou'), { detail: 'DETALHE-MARCADO' });
      });
    },
    { prefix: BASE },
  );
  const resposta = await isolado.inject({ url: `${BASE}/falha`, headers: { 'x-api-key': chaveParceiro() } });
  await isolado.close();
  expect(linha(resposta)).toBe('{"error":"internal_error"} 500');
  expect(linhas).toHaveLength(1);
  expect(JSON.parse(linhas[0]!).msg).toBe('falhou');
  expect(linhas[0]).not.toContain('MARCADO');
});
