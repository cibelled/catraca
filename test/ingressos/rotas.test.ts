import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { montarApp } from '../../src/app.js';
import { pool } from '../../src/db.js';
import { iniciarWorkerGateway } from '../../src/ingressos/worker.js';
import { FORM_VALIDO, avisoDe, clienteNovo, criarEventoTeste, type Cliente } from '../apoio-eventos.js';
import { contarIngressos, esperarStatusTeste, statusDe } from '../apoio-ingressos.js';

let app: FastifyInstance;
let org: Cliente;
let par: Cliente;
let pararWorker: () => Promise<void>;
beforeAll(async () => {
  app = await montarApp();
  org = await clienteNovo(app, 'organizador');
  par = await clienteNovo(app, 'participante');
  pararWorker = iniciarWorkerGateway(20);
});
afterAll(async () => {
  await pararWorker();
  await app.close();
});

const APROVA = '4000000000000001';
const LENTO_APROVA = '4000000000000003';
const LENTO_RECUSA = '4000000000000004';
const FORMULARIO = '<form id="comprar"';
const ESGOTADO = '<p class="esgotado">Ingressos esgotados</p>';

const comprar = (cliente: Cliente, id: string, numeroCartao: string) =>
  cliente.post(`/eventos/${id}/comprar`, { numeroCartao });
const itemDaVitrine = async (id: string) =>
  (await app.inject('/')).body.split('\n').find((linha) => linha.includes(`data-evento="${id}"`));

async function ultimoIngresso(eventoId: string): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    'SELECT id FROM ingressos WHERE evento_id = $1 ORDER BY criado_em DESC LIMIT 1',
    [eventoId],
  );
  return rows[0]!.id;
}

it('F03-AC01 a compra responde 303 para /meus-ingressos sem esperar o gateway', async () => {
  const { id } = await criarEventoTeste(org.usuario.id);
  const inicio = performance.now();
  const resposta = await comprar(par, id, LENTO_APROVA);
  expect(performance.now() - inicio).toBeLessThan(1000);
  expect(resposta.statusCode).toBe(303);
  expect(resposta.headers.location).toBe('/meus-ingressos');
  expect(await statusDe(await ultimoIngresso(id))).toBe('pending');
});

it.each([
  ['F03-AC02', APROVA, 'confirmed'],
  ['F03-AC03', '4000000000000002', 'declined'],
  ['F03-AC03', '4000000000000009', 'declined'],
  ['F03-AC03', LENTO_RECUSA, 'declined'],
  ['F03-AC03', LENTO_APROVA, 'confirmed'],
] as const)('%s o cartão %s termina em %s', async (_id, cartao, status) => {
  const { id } = await criarEventoTeste(org.usuario.id);
  expect((await comprar(par, id, cartao)).statusCode).toBe(303);
  await esperarStatusTeste(await ultimoIngresso(id), status, 3000);
});

it('F03-AC05 pendente ocupa a vaga; a recusa devolve o formulário e a venda', async () => {
  const { id } = await criarEventoTeste(org.usuario.id, { lotacao: 1 });
  expect((await app.inject(`/eventos/${id}`)).body).toContain(FORMULARIO);
  expect((await comprar(par, id, LENTO_RECUSA)).statusCode).toBe(303);

  const cheio = (await app.inject(`/eventos/${id}`)).body;
  expect(cheio).toContain(ESGOTADO);
  expect(cheio).not.toContain(FORMULARIO);

  await esperarStatusTeste(await ultimoIngresso(id), 'declined', 3000);
  const livre = (await app.inject(`/eventos/${id}`)).body;
  expect(livre).toContain(FORMULARIO);
  expect(livre).not.toContain('Ingressos esgotados');
  expect((await comprar(par, id, APROVA)).statusCode).toBe(303);
});

it('F03-AC06 esgotado na página do evento, na vitrine e na tentativa de compra', async () => {
  const { id } = await criarEventoTeste(org.usuario.id, { lotacao: 1 });
  expect(await itemDaVitrine(id)).not.toContain('Ingressos esgotados');
  await comprar(par, id, APROVA);

  expect(await itemDaVitrine(id)).toContain(ESGOTADO);
  const recusa = await comprar(par, id, APROVA);
  expect(recusa.statusCode).toBe(409);
  expect(avisoDe(recusa)).toBe('Ingressos esgotados');
  expect(recusa.body).toContain(ESGOTADO);
  expect(recusa.body).not.toContain(FORMULARIO);
  expect(await contarIngressos(id)).toBe(1);
});

it('F03-AC08 cartão inválido responde 422 com a página do evento, sem gravar nem reexibir o número', async () => {
  const { id, nome } = await criarEventoTeste(org.usuario.id);
  for (const cartao of ['123', '400000000000001', '40000000000000011', '4000abcd00000001', '']) {
    const resposta = await comprar(par, id, cartao);
    expect(resposta.statusCode).toBe(422);
    expect(avisoDe(resposta)).toBe('Cartão deve ter 16 dígitos');
    expect(resposta.body).toContain(nome);
    expect(resposta.body).toContain(FORMULARIO);
    if (cartao) expect(resposta.body).not.toContain(cartao);
  }
  expect((await par.post(`/eventos/${id}/comprar`)).statusCode).toBe(422);
  expect(await contarIngressos(id)).toBe(0);
});

it('F03-AC14 só participante compra, e só evento à venda', async () => {
  const { id } = await criarEventoTeste(org.usuario.id);
  const visitante = await app.inject({ method: 'POST', url: `/eventos/${id}/comprar` });
  expect(visitante.statusCode).toBe(303);
  expect(visitante.headers.location).toBe('/entrar');

  const organizador = await comprar(org, id, APROVA);
  expect(organizador.statusCode).toBe(403);
  expect(avisoDe(organizador)).toBe('Acesso restrito a participantes');
  expect(await contarIngressos(id)).toBe(0);

  const rascunho = await criarEventoTeste(org.usuario.id, { status: 'rascunho' });
  const cancelado = await criarEventoTeste(org.usuario.id, { status: 'cancelado' });
  for (const alvo of [rascunho.id, cancelado.id, 'evt_naoexiste000', '123', '%ZZ']) {
    // O 404 vem antes da validação do cartão.
    for (const cartao of [APROVA, '123']) {
      const resposta = await comprar(par, alvo, cartao);
      expect(resposta.statusCode).toBe(404);
      expect(avisoDe(resposta)).toBe('Evento não encontrado');
    }
  }
});

it('F03-AC15 30 compras HTTP simultâneas não produzem 500', async () => {
  const { id } = await criarEventoTeste(org.usuario.id, { lotacao: 5 });
  const respostas = await Promise.all(Array.from({ length: 30 }, () => comprar(par, id, LENTO_APROVA)));
  const contagem = (status: number) => respostas.filter((r) => r.statusCode === status).length;
  expect([contagem(303), contagem(409)]).toEqual([5, 25]);
});

it('X-F02-F03-01 o evento só vende depois de publicado na página de gestão', async () => {
  const criado = await org.post('/organizador/eventos', FORM_VALIDO);
  const id = criado.headers.location!.split('/').pop()!;
  expect((await comprar(par, id, LENTO_APROVA)).statusCode).toBe(404);
  expect((await org.post(`/organizador/eventos/${id}/publicar`)).statusCode).toBe(303);
  expect((await comprar(par, id, LENTO_APROVA)).statusCode).toBe(303);
  expect(await statusDe(await ultimoIngresso(id))).toBe('pending');
});
