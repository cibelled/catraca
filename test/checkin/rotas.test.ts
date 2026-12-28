import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { montarApp } from '../../src/app.js';
import { avisoDe, clienteNovo, criarEventoTeste, type Cliente } from '../apoio-eventos.js';
import { gravarIngresso, linhaDoIngresso, painelDe } from './apoio-checkin.js';

let app: FastifyInstance;
let a: Cliente;
let b: Cliente;
beforeAll(async () => {
  app = await montarApp();
  a = await clienteNovo(app, 'organizador');
  b = await clienteNovo(app, 'organizador');
});
afterAll(() => app.close());

const gestao = (id: string) => `/organizador/eventos/${id}`;

it('F06-AC07 painel com os seis rótulos, na ordem, e a receita em reais', async () => {
  const { id } = await criarEventoTeste(a.usuario.id, { lotacao: 10 });
  await gravarIngresso(id, 'confirmed', { precoCentavos: 123_456, checkIn: true });
  await gravarIngresso(id, 'pending');
  await gravarIngresso(id, 'refunded');
  const { body } = await a.get(gestao(id));
  expect([...body.matchAll(/<dt>([^<]*)<\/dt>/g)].map((m) => m[1])).toEqual([
    'Confirmados', 'Pendentes', 'Check-ins', 'Vagas disponíveis', 'Receita', 'Estornados',
  ]);
  expect(painelDe(body)).toBe(
    'confirmados=1 pendentes=1 checkins=1 vagas=8 receita=R$ 1.234,56 estornados=1',
  );
});

it('X-F02-F06-01 check-in e painel ficam na página de gestão, e o código de B não entra no evento de A', async () => {
  const { id } = await criarEventoTeste(a.usuario.id);
  const deB = await gravarIngresso((await criarEventoTeste(b.usuario.id)).id, 'confirmed');
  const deA = await gravarIngresso(id, 'confirmed');
  const { body } = await a.get(gestao(id));
  expect(body).toContain(`<form id="checkin" method="post" action="${gestao(id)}/checkin">`);
  expect(body).toContain('data-painel="confirmados"');

  const recusado = await a.post(`${gestao(id)}/checkin`, { codigo: deB.codigo });
  expect(recusado.statusCode).toBe(200);
  expect(avisoDe(recusado)).toBe('Ingresso inválido para este evento');
  expect((await linhaDoIngresso(deB.id)).check_in_em).toBeNull();

  const liberado = await a.post(`${gestao(id)}/checkin`, { codigo: ` ${deA.codigo.toLowerCase()} ` });
  expect(liberado.statusCode).toBe(200);
  expect(avisoDe(liberado)).toBe('Entrada liberada');
  // A própria resposta já traz o painel com o check-in.
  expect(painelDe(liberado.body)).toContain('checkins=1');
});

it('F06-AC01 formulário sem código responde a mensagem de inválido, não um erro', async () => {
  const { id } = await criarEventoTeste(a.usuario.id);
  const resposta = await a.post(`${gestao(id)}/checkin`);
  expect(resposta.statusCode).toBe(200);
  expect(avisoDe(resposta)).toBe('Ingresso inválido para este evento');
});

it('F06-AC02 em evento cancelado o campo continua e mostra Evento cancelado', async () => {
  const { id } = await criarEventoTeste(a.usuario.id, { status: 'cancelado' });
  const { codigo } = await gravarIngresso(id, 'refunded');
  expect((await a.get(gestao(id))).body).toContain('<form id="checkin"');
  const resposta = await a.post(`${gestao(id)}/checkin`, { codigo });
  expect(resposta.statusCode).toBe(200);
  expect(avisoDe(resposta)).toBe('Evento cancelado');
});

it('F06-AC10 só o dono faz check-in: outro organizador recebe 404, participante 403 e visitante 303', async () => {
  const { id, nome } = await criarEventoTeste(a.usuario.id);
  const ingresso = await gravarIngresso(id, 'confirmed');
  const antes = await linhaDoIngresso(ingresso.id);
  const url = `${gestao(id)}/checkin`;
  const form = { codigo: ingresso.codigo };

  const alheia = await b.post(url, form);
  expect(alheia.statusCode).toBe(404);
  expect(avisoDe(alheia)).toBe('Evento não encontrado');
  expect(alheia.body).not.toContain(nome);
  expect(alheia.body).not.toContain('data-painel');
  for (const estranho of ['evt_naoexiste000', '123', '%ZZ', '%00']) {
    expect((await a.post(`${gestao(estranho)}/checkin`, form)).statusCode).toBe(404);
  }

  expect((await (await clienteNovo(app, 'participante')).post(url, form)).statusCode).toBe(403);
  const visitante = await app.inject({ method: 'POST', url });
  expect(visitante.statusCode).toBe(303);
  expect(visitante.headers.location).toBe('/entrar');

  expect(await linhaDoIngresso(ingresso.id)).toEqual(antes);
});

it('X-F02-F06-02 B abre a página de gestão de A e recebe 404 sem nenhum número do painel', async () => {
  const { id, nome } = await criarEventoTeste(a.usuario.id);
  await gravarIngresso(id, 'confirmed', { precoCentavos: 98_765 });
  const resposta = await b.get(gestao(id));
  expect(resposta.statusCode).toBe(404);
  expect(resposta.body).not.toMatch(/data-painel|987,65/);
  expect(resposta.body).not.toContain(nome);
});
