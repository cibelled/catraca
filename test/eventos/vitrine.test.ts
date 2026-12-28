import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { montarApp } from '../../src/app.js';
import { formatarDataHora } from '../../src/web/formatos.js';
import { avisoDe, clienteNovo, criarEventoTeste, type Cliente } from '../apoio-eventos.js';

let app: FastifyInstance;
let org: Cliente;
beforeAll(async () => {
  app = await montarApp();
  org = await clienteNovo(app, 'organizador');
});
afterAll(() => app.close());

const linhaDe = (body: string, id: string) => body.split('\n').find((linha) => linha.includes(`data-evento="${id}"`));

it('F02-AC04 rascunho fica fora da vitrine; publicado entra com nome e preço', async () => {
  const { id, nome } = await criarEventoTeste(org.usuario.id, { status: 'rascunho', precoCentavos: 10000 });
  expect((await app.inject('/')).body).not.toContain(nome);
  const oculto = await app.inject(`/eventos/${id}`);
  expect(oculto.statusCode).toBe(404);
  expect(avisoDe(oculto)).toBe('Evento não encontrado');
  expect(oculto.body).not.toContain(nome);

  expect((await org.post(`/organizador/eventos/${id}/publicar`)).statusCode).toBe(303);
  const linha = linhaDe((await app.inject('/')).body, id);
  expect(linha).toContain(nome);
  expect(linha).toContain('R$ 100,00');
  expect((await app.inject(`/eventos/${id}`)).statusCode).toBe(200);
});

it('F02-AC11 cada item mostra nome, data, local, preço e link, numa linha só', async () => {
  const evento = await criarEventoTeste(org.usuario.id, { nome: 'Show\n<i>', local: 'Bar & Cia', precoCentavos: 123456 });
  const linha = linhaDe((await app.inject('/')).body, evento.id);
  expect(linha).toMatch(/^\s*<article class="evento".*<\/article>$/);
  for (const texto of ['Show &lt;i&gt;', formatarDataHora(evento.iniciaEm), 'Bar &amp; Cia', 'R$ 1.234,56', `href="/eventos/${evento.id}"`]) {
    expect(linha).toContain(texto);
  }
  const { body } = await app.inject(`/eventos/${evento.id}`);
  for (const texto of [formatarDataHora(evento.iniciaEm), 'Bar &amp; Cia', 'R$ 1.234,56']) expect(body).toContain(texto);
});

it('F02-AC11 evento cancelado não aparece e a página dele responde 404', async () => {
  const { id, nome } = await criarEventoTeste(org.usuario.id, { status: 'cancelado' });
  expect((await app.inject('/')).body).not.toContain(nome);
  expect((await app.inject(`/eventos/${id}`)).statusCode).toBe(404);
});

it.each(['evt_naoexiste000', '123', '%20', '%ZZ', 'x'.repeat(300)])('id público "%s" responde 404', async (id) => {
  const resposta = await app.inject(`/eventos/${id}`);
  expect(resposta.statusCode).toBe(404);
  expect(avisoDe(resposta)).toBe('Evento não encontrado');
});
