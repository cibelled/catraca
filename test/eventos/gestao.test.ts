import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { montarApp } from '../../src/app.js';
import { pool } from '../../src/db.js';
import { buscarEvento } from '../../src/eventos/repositorio.js';
import type { Evento } from '../../src/eventos/tipos.js';
import { trocarSegmentosInvalidos } from '../../src/web/urls.js';
import { FORM_VALIDO, avisoDe, clienteNovo, criarEventoTeste, type Cliente } from '../apoio-eventos.js';

let app: FastifyInstance;
let a: Cliente;
let b: Cliente;
let evento: Evento;
beforeAll(async () => {
  app = await montarApp();
  a = await clienteNovo(app, 'organizador');
  b = await clienteNovo(app, 'organizador');
  evento = await criarEventoTeste(a.usuario.id, {
    nome: 'Segredo de A', local: 'Local de A', lotacao: 77, precoCentavos: 4321, status: 'rascunho',
  });
});
afterAll(() => app.close());

const DADOS_DE_A = /Segredo de A|Local de A|Lotação|43,21/;

it('F02-AC07 página de gestão do próprio evento, com edição e Publicar só em rascunho', async () => {
  const url = `/organizador/eventos/${evento.id}`;
  const rascunho = await a.get(url);
  expect(rascunho.statusCode).toBe(200);
  expect(rascunho.body).toContain(`<form id="editar" method="post" action="${url}">`);
  expect(rascunho.body).toContain(`<form id="publicar" method="post" action="${url}/publicar">`);
  expect(rascunho.body).toMatch(/<!-- secao:cancelar -->\s*<!-- secao:checkin -->\s*<!-- secao:painel -->/);

  const publicado = await criarEventoTeste(a.usuario.id);
  const { body } = await a.get(`/organizador/eventos/${publicado.id}`);
  expect(body).toContain('<form id="editar"');
  expect(body).not.toContain('<form id="publicar"');
});

it('F02-AC09 outro organizador recebe 404 sem dados, e nada muda', async () => {
  const url = `/organizador/eventos/${evento.id}`;
  for (const resposta of [await b.get(url), await b.post(url, FORM_VALIDO), await b.post(`${url}/publicar`)]) {
    expect(resposta.statusCode).toBe(404);
    expect(avisoDe(resposta)).toBe('Evento não encontrado');
    expect(resposta.body).not.toMatch(DADOS_DE_A);
  }
  expect(await buscarEvento(pool, evento.id)).toEqual(evento);
});

it.each([
  'evt_naoexiste000', '123', "abc'--", '%20', '..%2F..', 'x'.repeat(300), '%ZZ', '%', '%FF', '%00', '%2FZ%E0%A4',
])('F02-AC09 id "%s" responde 404 em toda rota de gestão', async (id) => {
  const url = `/organizador/eventos/${id}`;
  for (const resposta of [await a.get(url), await a.post(url, FORM_VALIDO), await a.post(`${url}/publicar`)]) {
    expect(resposta.statusCode).toBe(404);
    expect(avisoDe(resposta)).toBe('Evento não encontrado');
  }
});

it('F02-AC10 e X-F01-F02-02 participante recebe 403 e visitante 303, sem dados do evento', async () => {
  const url = `/organizador/eventos/${evento.id}`;
  const participante = await clienteNovo(app, 'participante');
  for (const resposta of [await participante.get(url), await participante.post(`${url}/publicar`)]) {
    expect(resposta.statusCode).toBe(403);
    expect(avisoDe(resposta)).toBe('Acesso restrito a organizadores');
    expect(resposta.body).not.toMatch(DADOS_DE_A);
  }
  for (const method of ['GET', 'POST'] as const) {
    const resposta = await app.inject({ method, url });
    expect(resposta.statusCode).toBe(303);
    expect(resposta.headers.location).toBe('/entrar');
    expect(resposta.body).not.toMatch(DADOS_DE_A);
  }
  expect(await buscarEvento(pool, evento.id)).toEqual(evento);
});

it('trocarSegmentosInvalidos só mexe no segmento malformado do caminho', () => {
  expect(trocarSegmentosInvalidos('/eventos/%ZZ/comprar?x=%ZZ')).toBe('/eventos/__invalido__/comprar?x=%ZZ');
  expect(trocarSegmentosInvalidos('/eventos/a%20b?c=1')).toBe('/eventos/a%20b?c=1');
  expect(trocarSegmentosInvalidos('/')).toBe('/');
});
