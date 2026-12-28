import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { montarApp } from '../../src/app.js';
import { aplicarRespostaGateway } from '../../src/ingressos/gateway.js';
import { clienteNovo, criarEventoTeste, type Cliente } from '../apoio-eventos.js';
import { comprarTeste, statusDe } from '../apoio-ingressos.js';

let app: FastifyInstance;
let org: Cliente;
let par: Cliente;
beforeAll(async () => {
  app = await montarApp();
  org = await clienteNovo(app, 'organizador');
  par = await clienteNovo(app, 'participante');
});
afterAll(() => app.close());

it('F05-AC06 o formulário de uma página aberta antes de 2 compras cancela o evento e as duas', async () => {
  const { id } = await criarEventoTeste(org.usuario.id);
  const aberta = (await org.get(`/organizador/eventos/${id}`)).body;

  const confirmado = await comprarTeste(id, par.usuario, '4000000000000001');
  await aplicarRespostaGateway(confirmado);
  expect(await statusDe(confirmado)).toBe('confirmed');
  const pendente = await comprarTeste(id, par.usuario, '4000000000000003');

  const formulario = /<form id="cancelar" method="post" action="([^"]+)">(.*?)<\/form>/s.exec(aberta)!;
  expect(formulario[2]).not.toContain('<input'); // nada na página depende do estado do evento
  expect((await org.post(formulario[1]!)).statusCode).toBe(303);

  expect((await org.get(`/organizador/eventos/${id}`)).body).toContain('Status: Cancelado');
  expect(await statusDe(confirmado)).toBe('refunded');
  expect(await statusDe(pendente)).toBe('cancelled');
});
