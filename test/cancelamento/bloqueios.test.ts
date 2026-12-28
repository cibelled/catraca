import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { montarApp } from '../../src/app.js';
import { pool } from '../../src/db.js';
import { buscarEvento } from '../../src/eventos/repositorio.js';
import { FORM_VALIDO, avisoDe, clienteNovo, criarEventoTeste, type Cliente } from '../apoio-eventos.js';

let app: FastifyInstance;
let org: Cliente;
beforeAll(async () => {
  app = await montarApp();
  org = await clienteNovo(app, 'organizador');
});
afterAll(() => app.close());

async function eventoCancelado(): Promise<string> {
  const { id } = await criarEventoTeste(org.usuario.id);
  expect((await org.post(`/organizador/eventos/${id}/cancelar`)).statusCode).toBe(303);
  return `/organizador/eventos/${id}`;
}

it('F05-AC04 e X-F02-F05-01 a gestão de evento cancelado não tem editar, publicar nem cancelar', async () => {
  const { body } = await org.get(await eventoCancelado());
  expect(body).toContain('Status: Cancelado');
  expect(body).not.toMatch(/<form id="(editar|publicar|cancelar)"/);
});

it('F05-AC04 editar, publicar e cancelar de novo respondem 409 e nada muda', async () => {
  const url = await eventoCancelado();
  const id = url.split('/').pop()!;
  const antes = await buscarEvento(pool, id);

  const casos: [string, Record<string, string>, string][] = [
    [url, FORM_VALIDO, 'Evento cancelado não pode ser editado'],
    [url, { ...FORM_VALIDO, lotacao: '0' }, 'Evento cancelado não pode ser editado'], // antes da validação
    [`${url}/publicar`, {}, 'Evento cancelado não pode ser publicado'],
    [`${url}/cancelar`, {}, 'Evento já cancelado'],
  ];
  for (const [rota, campos, aviso] of casos) {
    const resposta = await org.post(rota, campos);
    expect(resposta.statusCode).toBe(409);
    expect(avisoDe(resposta)).toBe(aviso);
    expect(resposta.body).toContain('Status: Cancelado');
  }
  expect(await buscarEvento(pool, id)).toEqual(antes);
});

it('F05-AC04 a posse vem antes: evento cancelado de outro organizador responde 404', async () => {
  const url = await eventoCancelado();
  const outro = await clienteNovo(app, 'organizador');
  for (const rota of [url, `${url}/publicar`, `${url}/cancelar`]) {
    expect((await outro.post(rota, FORM_VALIDO)).statusCode).toBe(404);
  }
});
