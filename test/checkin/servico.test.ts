import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { TicketApi } from '../../src/api/serializacao.js';
import { montarApp } from '../../src/app.js';
import type { Usuario } from '../../src/auth/tipos.js';
import { fazerCheckin } from '../../src/checkin/servico.js';
import { pool } from '../../src/db.js';
import { buscarIngressoPorCodigo } from '../../src/ingressos/repositorio.js';
import { BASE, api } from '../api/apoio-api.js';
import { criarEventoTeste } from '../apoio-eventos.js';
import { criarUsuarioTeste } from '../apoio.js';
import { gravarIngresso, linhaDoIngresso } from './apoio-checkin.js';

let app: FastifyInstance;
let org: Usuario;
beforeAll(async () => {
  app = await montarApp();
  org = await criarUsuarioTeste('organizador');
});
afterAll(() => app.close());

const INVALIDO = 'Ingresso inválido para este evento';

it('F06-AC01 código inexistente, malformado ou de outro evento é inválido', async () => {
  const { id } = await criarEventoTeste(org.id);
  const outro = await criarEventoTeste(org.id);
  const alheio = await gravarIngresso(outro.id, 'confirmed');
  const antes = await linhaDoIngresso(alheio.id);

  const malformados = ['', '   ', 'ABC', "' OR 1=1 --", `${alheio.codigo}X`, 'x'.repeat(5000)];
  for (const codigo of ['ZZZZZZZZ', alheio.codigo, ...malformados]) {
    expect(await fazerCheckin(id, codigo)).toBe(INVALIDO);
  }
  expect(await linhaDoIngresso(alheio.id)).toEqual(antes);
  expect(await fazerCheckin('evt_naoexiste000', alheio.codigo)).toBe(INVALIDO);
});

it('F06-AC02 em evento cancelado, ingresso do próprio evento mostra Evento cancelado', async () => {
  const { id } = await criarEventoTeste(org.id, { status: 'cancelado' });
  const ingressos = [
    await gravarIngresso(id, 'refunded'),
    await gravarIngresso(id, 'cancelled'),
    await gravarIngresso(id, 'declined'),
    await gravarIngresso(id, 'refunded', { checkIn: true }),
  ];
  for (const ingresso of ingressos) {
    const antes = await linhaDoIngresso(ingresso.id);
    expect(await fazerCheckin(id, ingresso.codigo)).toBe('Evento cancelado');
    expect(await linhaDoIngresso(ingresso.id)).toEqual(antes);
  }
});

it('F06-AC03 pendente e recusado não entram, e nada é gravado', async () => {
  const { id } = await criarEventoTeste(org.id);
  for (const status of ['pending', 'declined'] as const) {
    const ingresso = await gravarIngresso(id, status);
    const antes = await linhaDoIngresso(ingresso.id);
    expect(await fazerCheckin(id, ingresso.codigo)).toBe('Ingresso não confirmado');
    expect(await linhaDoIngresso(ingresso.id)).toEqual(antes);
  }
});

it('F06-AC04 o segundo check-in do mesmo código mostra já utilizado e mantém o horário do primeiro', async () => {
  const { id } = await criarEventoTeste(org.id);
  const { id: ingressoId, codigo } = await gravarIngresso(id, 'confirmed');
  expect(await fazerCheckin(id, codigo)).toBe('Entrada liberada');
  const depoisDoPrimeiro = await linhaDoIngresso(ingressoId);
  expect(await fazerCheckin(id, codigo)).toBe('Ingresso já utilizado');
  expect(await linhaDoIngresso(ingressoId)).toEqual(depoisDoPrimeiro);
});

it('F06-AC05 entrada liberada grava só o check-in, e a API passa a responder checkedIn true', async () => {
  const { id } = await criarEventoTeste(org.id);
  const ingresso = await gravarIngresso(id, 'confirmed');
  const naApi = async () =>
    (await api(app, { url: `${BASE}/tickets/${ingresso.id}` })).json<TicketApi>();
  const antes = await linhaDoIngresso(ingresso.id);
  expect((await naApi()).checkedIn).toBe(false);

  expect(await fazerCheckin(id, ingresso.codigo)).toBe('Entrada liberada');

  expect(await naApi()).toMatchObject({ checkedIn: true, status: 'confirmed' });
  expect(await linhaDoIngresso(ingresso.id)).toEqual({ ...antes, check_in_em: expect.any(Date) });
  expect((await buscarIngressoPorCodigo(pool, ingresso.codigo))?.checkInEm).toBeInstanceOf(Date);
});

it('F06-AC06 código de outro evento vence o cancelamento, e o código é normalizado', async () => {
  const cancelado = await criarEventoTeste(org.id, { status: 'cancelado' });
  const { id } = await criarEventoTeste(org.id);
  const { codigo } = await gravarIngresso(id, 'confirmed');
  expect(await fazerCheckin(cancelado.id, codigo)).toBe(INVALIDO);
  expect(await fazerCheckin(cancelado.id, 'ZZZZZZZZ')).toBe(INVALIDO);
  expect(await fazerCheckin(id, `  ${codigo.toLowerCase()} `)).toBe('Entrada liberada');
});
