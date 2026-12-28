import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { montarApp } from '../../src/app.js';
import { pool } from '../../src/db.js';
import { buscarEvento } from '../../src/eventos/repositorio.js';
import { vagasDisponiveis } from '../../src/eventos/vagas.js';
import { comprarIngresso } from '../../src/ingressos/compra.js';
import { avisoDe, clienteNovo, criarEventoTeste, type Cliente } from '../apoio-eventos.js';
import { compradorDe, contarIngressos } from '../apoio-ingressos.js';

let app: FastifyInstance;
let org: Cliente;
let par: Cliente;
beforeAll(async () => {
  app = await montarApp();
  org = await clienteNovo(app, 'organizador');
  par = await clienteNovo(app, 'participante');
});
afterAll(() => app.close());

const APROVA = '4000000000000001';

it('F05-AC05 evento cancelado não vende e tem 0 vagas disponíveis', async () => {
  const { id } = await criarEventoTeste(org.usuario.id);
  const comprar = () => par.post(`/eventos/${id}/comprar`, { numeroCartao: APROVA });
  expect((await comprar()).statusCode).toBe(303);
  expect(await vagasDisponiveis(pool, (await buscarEvento(pool, id))!)).toBe(4);

  expect((await org.post(`/organizador/eventos/${id}/cancelar`)).statusCode).toBe(303);

  const recusada = await comprar();
  expect(recusada.statusCode).toBe(404);
  expect(avisoDe(recusada)).toBe('Evento não encontrado');
  expect(await comprarIngresso(id, compradorDe(par.usuario), APROVA)).toEqual({
    ok: false,
    motivo: 'evento_indisponivel',
  });
  expect(await contarIngressos(id)).toBe(1);
  expect(await vagasDisponiveis(pool, (await buscarEvento(pool, id))!)).toBe(0);
});
