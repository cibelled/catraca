import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { montarApp } from '../../src/app.js';
import { pool } from '../../src/db.js';
import { buscarEvento } from '../../src/eventos/repositorio.js';
import { avisoDe, clienteNovo, criarEventoTeste, type Cliente } from '../apoio-eventos.js';

let app: FastifyInstance;
let org: Cliente;
beforeAll(async () => {
  app = await montarApp();
  org = await clienteNovo(app, 'organizador');
});
afterAll(() => app.close());

const gestao = (id: string) => `/organizador/eventos/${id}`;

it('F05-AC01 cancelar tira o evento da vitrine e a gestão mostra Status: Cancelado', async () => {
  const { id, nome } = await criarEventoTeste(org.usuario.id);
  expect((await app.inject('/')).body).toContain(nome);
  expect((await org.get(gestao(id))).body).toContain(
    `<form id="cancelar" method="post" action="/organizador/eventos/${id}/cancelar">`,
  );

  const resposta = await org.post(`${gestao(id)}/cancelar`);
  expect(resposta.statusCode).toBe(303);
  expect(resposta.headers.location).toBe(gestao(id));

  expect((await org.get(gestao(id))).body).toContain('<p data-campo="status">Status: Cancelado</p>');
  expect((await app.inject('/')).body).not.toContain(nome);
  expect((await app.inject(`/eventos/${id}`)).statusCode).toBe(404);
});

it('F05-AC07 rascunho não mostra o botão Cancelar, e cancelar responde 409', async () => {
  const { id } = await criarEventoTeste(org.usuario.id, { status: 'rascunho' });
  expect((await org.get(gestao(id))).body).not.toContain('<form id="cancelar"');
  const resposta = await org.post(`${gestao(id)}/cancelar`);
  expect(resposta.statusCode).toBe(409);
  expect(avisoDe(resposta)).toBe('Só evento publicado pode ser cancelado');
  expect(resposta.body).toContain('Status: Rascunho');
  expect((await buscarEvento(pool, id))?.status).toBe('rascunho');
});

it('F05-AC09 só o dono cancela: outro organizador recebe 404, participante 403 e visitante 303', async () => {
  const { id, nome } = await criarEventoTeste(org.usuario.id);
  const url = `${gestao(id)}/cancelar`;

  const alheia = await (await clienteNovo(app, 'organizador')).post(url);
  expect(alheia.statusCode).toBe(404);
  expect(avisoDe(alheia)).toBe('Evento não encontrado');
  expect(alheia.body).not.toContain(nome);

  expect((await (await clienteNovo(app, 'participante')).post(url)).statusCode).toBe(403);
  const visitante = await app.inject({ method: 'POST', url });
  expect(visitante.statusCode).toBe(303);
  expect(visitante.headers.location).toBe('/entrar');

  expect((await buscarEvento(pool, id))?.status).toBe('publicado');
});
