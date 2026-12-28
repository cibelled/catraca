import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { montarApp } from '../../src/app.js';
import { pool } from '../../src/db.js';
import { avisoDe, clienteNovo, criarEventoTeste, type Cliente } from '../apoio-eventos.js';

let app: FastifyInstance;
let org: Cliente;
beforeAll(async () => {
  app = await montarApp();
  org = await clienteNovo(app, 'organizador');
});
afterAll(() => app.close());

it('F02-AC05 publicar um rascunho muda o status; publicar de novo responde 409', async () => {
  const { id } = await criarEventoTeste(org.usuario.id, { status: 'rascunho' });
  const resposta = await org.post(`/organizador/eventos/${id}/publicar`);
  expect(resposta.statusCode).toBe(303);
  expect(resposta.headers.location).toBe(`/organizador/eventos/${id}`);
  expect((await org.get(`/organizador/eventos/${id}`)).body).toContain('<p data-campo="status">Status: Publicado</p>');

  const gravado = () => pool.query('SELECT publicado_em FROM eventos WHERE id = $1', [id]).then((r) => r.rows[0]);
  const antes = await gravado();
  expect(antes.publicado_em).toBeInstanceOf(Date);
  const repetida = await org.post(`/organizador/eventos/${id}/publicar`);
  expect(repetida.statusCode).toBe(409);
  expect(avisoDe(repetida)).toBe('Evento já publicado');
  expect(await gravado()).toEqual(antes);
});

it('F02-AC05 duas publicações simultâneas: só uma vale, e a recusa já mostra o status novo', async () => {
  const { id } = await criarEventoTeste(org.usuario.id, { status: 'rascunho' });
  const respostas = await Promise.all([1, 2].map(() => org.post(`/organizador/eventos/${id}/publicar`)));
  expect(respostas.map((r) => r.statusCode).sort()).toEqual([303, 409]);
  const recusa = respostas.find((r) => r.statusCode === 409)!;
  expect(recusa.body).toContain('Status: Publicado');
  expect(recusa.body).not.toContain('<form id="publicar"');
});

it('evento cancelado não volta a publicado', async () => {
  const { id } = await criarEventoTeste(org.usuario.id, { status: 'cancelado' });
  expect((await org.post(`/organizador/eventos/${id}/publicar`)).statusCode).toBe(409);
  expect((await org.get(`/organizador/eventos/${id}`)).body).toContain('Status: Cancelado');
});
