import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { montarApp } from '../../src/app.js';
import { pool } from '../../src/db.js';
import { buscarIngresso } from '../../src/ingressos/repositorio.js';
import { FORM_VALIDO, clienteNovo, criarEventoTeste, type Cliente } from '../apoio-eventos.js';
import { contarIngressos, statusDe } from '../apoio-ingressos.js';
import {
  APROVA,
  BASE,
  EMAIL,
  EVENTO_INEXISTENTE,
  IDS_ESTRANHOS,
  LENTO_APROVA,
  LENTO_RECUSA,
  api,
  comprarApi,
  enviarCompra,
  linha,
  urlDeCompra,
} from './apoio-api.js';

let app: FastifyInstance;
let org: Cliente;
beforeAll(async () => {
  app = await montarApp();
  org = await clienteNovo(app, 'organizador');
});
afterAll(() => app.close());

const INVALIDO = '{"error":"invalid_request"} 422';
const INDISPONIVEL = '{"error":"event_not_available"} 404';
const ESGOTADO = '{"error":"sold_out"} 409';
const VALIDO = JSON.stringify({ buyerEmail: EMAIL, cardNumber: APROVA });

it('F04-AC03 compra válida responde 202 com o ingresso pendente, sem esperar o gateway', async () => {
  const { id } = await criarEventoTeste(org.usuario.id);
  const inicio = performance.now();
  const resposta = await comprarApi(app, id, LENTO_APROVA);
  expect(performance.now() - inicio).toBeLessThan(1000);
  expect(resposta.statusCode).toBe(202);
  expect(resposta.headers['content-type']).toBe('application/json; charset=utf-8');
  expect(resposta.body).toMatch(/^\{"ticketId":"tkt_[a-z0-9]{12}","code":"[A-HJ-NP-Y2-9]{8}","status":"pending"\}$/);

  const { ticketId, code } = resposta.json();
  expect(await buscarIngresso(pool, ticketId)).toMatchObject({
    eventoId: id,
    codigo: code,
    canal: 'api',
    compradorEmail: EMAIL,
  });
  expect(await statusDe(ticketId)).toBe('pending');
});

it('F04-AC03 aceita charset no Content-Type e ignora campos extras', async () => {
  const { id } = await criarEventoTeste(org.usuario.id);
  const corpo = JSON.stringify({ buyerEmail: EMAIL, cardNumber: APROVA, extra: 1 });
  expect((await enviarCompra(app, id, corpo, 'application/json; charset=utf-8')).statusCode).toBe(202);
});

it('F04-AC04 sem corpo e sem Content-Type responde 422', async () => {
  const resposta = await api(app, { method: 'POST', url: urlDeCompra(EVENTO_INEXISTENTE) });
  expect(linha(resposta)).toBe(INVALIDO);
});

const comCampos = (campos: Record<string, unknown>) =>
  JSON.stringify({ buyerEmail: EMAIL, cardNumber: APROVA, ...campos });

it.each([
  ['corpo vazio', ''],
  ['JSON malformado', '{'],
  ['text/plain', VALIDO, 'text/plain'],
  ['tipo parecido com JSON', VALIDO, 'application/jsonp'],
  ['array', '[]'],
  ['null', 'null'],
  ['sem buyerEmail', comCampos({ buyerEmail: undefined })],
  ['buyerEmail x', comCampos({ buyerEmail: 'x' })],
  ['buyerEmail com 255 caracteres', comCampos({ buyerEmail: `${'a'.repeat(243)}@example.com` })],
  ['buyerEmail com U+0000', comCampos({ buyerEmail: 'a\0@example.com' })],
  ['sem cardNumber', comCampos({ cardNumber: undefined })],
  ['cardNumber 123', comCampos({ cardNumber: '123' })],
  ['cardNumber com 17 dígitos', comCampos({ cardNumber: '40000000000000011' })],
  ['cardNumber com letras', comCampos({ cardNumber: '4000abcd00000001' })],
  ['cardNumber numérico', comCampos({ cardNumber: 4000000000000001 })],
])('F04-AC04 %s responde 422', async (_caso, corpo, tipo?: string) => {
  expect(linha(await enviarCompra(app, EVENTO_INEXISTENTE, corpo, tipo))).toBe(INVALIDO);
});

it('F04-AC04 o corpo inválido também é 422 em evento à venda, sem gravar nada', async () => {
  const { id } = await criarEventoTeste(org.usuario.id);
  expect(linha(await enviarCompra(app, id, comCampos({ buyerEmail: 'a\0@example.com' })))).toBe(INVALIDO);
  expect(linha(await enviarCompra(app, id, '{'))).toBe(INVALIDO);
  expect(await contarIngressos(id)).toBe(0);
});

it('F04-AC05 evento inexistente, em rascunho ou cancelado responde 404', async () => {
  const rascunho = await criarEventoTeste(org.usuario.id, { status: 'rascunho' });
  const cancelado = await criarEventoTeste(org.usuario.id, { status: 'cancelado' });
  for (const id of [EVENTO_INEXISTENTE, rascunho.id, cancelado.id]) {
    expect(linha(await comprarApi(app, id, APROVA))).toBe(INDISPONIVEL);
    expect(await contarIngressos(id)).toBe(0);
  }
});

it.each(IDS_ESTRANHOS)('F04-AC05 id estranho %s responde 404', async (id) => {
  expect(linha(await comprarApi(app, id, APROVA))).toBe(INDISPONIVEL);
});

it('F04-AC06 evento sem vaga responde 409 sem criar ingresso', async () => {
  const { id } = await criarEventoTeste(org.usuario.id, { lotacao: 1 });
  expect((await comprarApi(app, id, APROVA)).statusCode).toBe(202);
  expect(linha(await comprarApi(app, id, APROVA))).toBe(ESGOTADO);
  expect(await contarIngressos(id)).toBe(1);
});

it('X-F02-F04-02 rascunho criado na página de gestão não vende pela API', async () => {
  const criado = await org.post('/organizador/eventos', FORM_VALIDO);
  const id = criado.headers.location!.split('/').pop()!;
  expect(linha(await comprarApi(app, id, APROVA))).toBe(INDISPONIVEL);
});

it('X-F03-F04-01 vitrine e API dividem a mesma lotação', async () => {
  const par = await clienteNovo(app, 'participante');
  const { id } = await criarEventoTeste(org.usuario.id, { lotacao: 2 });
  expect((await par.post(`/eventos/${id}/comprar`, { numeroCartao: APROVA })).statusCode).toBe(303);
  expect((await comprarApi(app, id, LENTO_RECUSA)).statusCode).toBe(202);

  const eventos = (await api(app, { url: `${BASE}/events` })).json<{ id: string; availableSeats: number }[]>();
  expect(eventos.find((evento) => evento.id === id)?.availableSeats).toBe(0);
  expect((await app.inject(`/eventos/${id}`)).body).toContain('Ingressos esgotados');
  expect(linha(await comprarApi(app, id, APROVA))).toBe(ESGOTADO);
});
