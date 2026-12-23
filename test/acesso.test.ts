import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { montarApp } from '../src/app.js';
import { cookieDe, criarUsuarioTeste } from './apoio.js';

let app: FastifyInstance;
let organizador: string;
let participante: string;

beforeAll(async () => {
  app = await montarApp();
  const org = await criarUsuarioTeste('organizador');
  const par = await criarUsuarioTeste('participante');
  organizador = await cookieDe(app, org.email, org.senha);
  participante = await cookieDe(app, par.email, par.senha);
});
afterAll(() => app.close());

const abrir = (url: string, cookie = '') => app.inject({ url, headers: { cookie } });

it('F01-AC10 barreira organizador: visitante vai para /entrar', async () => {
  for (const cookie of ['', 'catraca_sessao=ses_naoexiste000', 'catraca_sessao=%00']) {
    const resposta = await abrir('/organizador/eventos', cookie);
    expect(resposta.statusCode).toBe(303);
    expect(resposta.headers.location).toBe('/entrar');
    expect(resposta.body).not.toContain('Seus eventos');
  }
});

it('F01-AC10 barreira organizador: participante recebe 403', async () => {
  const resposta = await abrir('/organizador/eventos', participante);
  expect(resposta.statusCode).toBe(403);
  expect(resposta.body).toContain('<p id="aviso">Acesso restrito a organizadores</p>');
  expect(resposta.body).not.toContain('Seus eventos');
});

it('F01-AC10 barreira organizador: organizador entra', async () => {
  const resposta = await abrir('/organizador/eventos', organizador);
  expect(resposta.statusCode).toBe(200);
  expect(resposta.body).toContain('Seus eventos');
});

it('requireParticipante: visitante 303, organizador 403, participante 200', async () => {
  const visitante = await abrir('/meus-ingressos');
  expect(visitante.statusCode).toBe(303);
  expect(visitante.headers.location).toBe('/entrar');

  const restrito = await abrir('/meus-ingressos', organizador);
  expect(restrito.statusCode).toBe(403);
  expect(restrito.body).toContain('<p id="aviso">Acesso restrito a participantes</p>');

  const liberado = await abrir('/meus-ingressos', participante);
  expect(liberado.statusCode).toBe(200);
  expect(liberado.body).toContain('Nenhum ingresso');
});

it('página inicial provisória e 404 em HTML', async () => {
  const inicio = await abrir('/');
  expect(inicio.statusCode).toBe(200);
  expect(inicio.body).toContain('<title>Catraca</title>');
  expect(inicio.body).toContain('Vitrine em breve');

  const perdida = await abrir('/nao-existe');
  expect(perdida.statusCode).toBe(404);
  expect(perdida.headers['content-type']).toContain('text/html');
  expect(perdida.body).toContain('Página não encontrada');
});
