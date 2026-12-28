import { beforeAll, expect, it } from 'vitest';
import type { Usuario } from '../../src/auth/tipos.js';
import { calcularPainel } from '../../src/checkin/painel.js';
import { pool } from '../../src/db.js';
import type { Evento } from '../../src/eventos/tipos.js';
import { vagasDisponiveis } from '../../src/eventos/vagas.js';
import { criarEventoTeste } from '../apoio-eventos.js';
import { criarUsuarioTeste } from '../apoio.js';
import { gravarIngresso } from './apoio-checkin.js';

let org: Usuario;
beforeAll(async () => {
  org = await criarUsuarioTeste('organizador');
});

/** As definições do R12, uma consulta por número. */
async function peloBanco(evento: Evento) {
  const numero = async (expressao: string, filtro: string) => {
    const { rows } = await pool.query<{ n: number }>(
      `SELECT (${expressao})::float8 AS n FROM ingressos WHERE evento_id = $1 AND ${filtro}`,
      [evento.id],
    );
    return rows[0]!.n;
  };
  return {
    confirmados: await numero('count(*)', `status = 'confirmed'`),
    pendentes: await numero('count(*)', `status = 'pending'`),
    checkins: await numero('count(*)', `status = 'confirmed' AND check_in_em IS NOT NULL`),
    vagasDisponiveis: await vagasDisponiveis(pool, evento),
    receitaCentavos: await numero('coalesce(sum(preco_centavos), 0)', `status = 'confirmed'`),
    estornados: await numero('count(*)', `status = 'refunded'`),
  };
}

it('F06-AC07 cada número é igual ao da consulta direta e às vagas da F03', async () => {
  const vazio = await criarEventoTeste(org.id, { lotacao: 7 });
  const misto = await criarEventoTeste(org.id, { lotacao: 9 });
  const cancelado = await criarEventoTeste(org.id, { lotacao: 9, status: 'cancelado' });
  await gravarIngresso(misto.id, 'confirmed', { checkIn: true });
  await gravarIngresso(misto.id, 'confirmed', { precoCentavos: 2550 });
  await gravarIngresso(misto.id, 'confirmed');
  await gravarIngresso(misto.id, 'pending');
  await gravarIngresso(misto.id, 'pending');
  for (const evento of [misto, cancelado]) {
    await gravarIngresso(evento.id, 'declined');
    await gravarIngresso(evento.id, 'refunded', { checkIn: true });
    await gravarIngresso(evento.id, 'cancelled');
  }

  expect(await calcularPainel(pool, vazio)).toEqual({
    confirmados: 0, pendentes: 0, checkins: 0, vagasDisponiveis: 7, receitaCentavos: 0, estornados: 0,
  });
  expect(await calcularPainel(pool, misto)).toEqual({
    confirmados: 3, pendentes: 2, checkins: 1, vagasDisponiveis: 4, receitaCentavos: 4550, estornados: 1,
  });
  expect(await calcularPainel(pool, cancelado)).toEqual({
    confirmados: 0, pendentes: 0, checkins: 0, vagasDisponiveis: 0, receitaCentavos: 0, estornados: 1,
  });
  for (const evento of [vazio, misto, cancelado]) {
    expect(await calcularPainel(pool, evento)).toEqual(await peloBanco(evento));
  }
});

it('F06-AC08 a receita soma o preço pago só pelos confirmados', async () => {
  const evento = await criarEventoTeste(org.id, { lotacao: 10, precoCentavos: 20_000 });
  await gravarIngresso(evento.id, 'confirmed', { precoCentavos: 10_000 });
  await gravarIngresso(evento.id, 'confirmed', { precoCentavos: 10_000 });
  await gravarIngresso(evento.id, 'confirmed', { precoCentavos: 15_000 });
  for (const status of ['declined', 'pending', 'refunded', 'cancelled'] as const) {
    await gravarIngresso(evento.id, status, { precoCentavos: 10_000 });
  }
  expect((await calcularPainel(pool, evento)).receitaCentavos).toBe(35_000);
});

it('F06-AC08 a receita passa do limite do integer sem erro', async () => {
  const evento = await criarEventoTeste(org.id);
  for (let i = 0; i < 2; i++) await gravarIngresso(evento.id, 'confirmed', { precoCentavos: 2_147_483_647 });
  expect((await calcularPainel(pool, evento)).receitaCentavos).toBe(4_294_967_294);
});

it('F06-AC09 confirmados, pendentes e receita somam vitrine e API', async () => {
  const evento = await criarEventoTeste(org.id, { lotacao: 10 });
  for (const canal of ['vitrine', 'api'] as const) {
    await gravarIngresso(evento.id, 'confirmed', { canal });
    await gravarIngresso(evento.id, 'pending', { canal });
  }
  expect(await calcularPainel(pool, evento)).toMatchObject({
    confirmados: 2, pendentes: 2, receitaCentavos: 2000, vagasDisponiveis: 6,
  });
});
