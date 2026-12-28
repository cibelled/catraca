import { beforeAll, expect, it } from 'vitest';
import type { Usuario } from '../../src/auth/tipos.js';
import { cancelarEvento } from '../../src/cancelamento/servico.js';
import { pool } from '../../src/db.js';
import { buscarEvento } from '../../src/eventos/repositorio.js';
import { criarEventoTeste } from '../apoio-eventos.js';
import { criarIngressoTeste, statusDe } from '../apoio-ingressos.js';
import { criarUsuarioTeste } from '../apoio.js';

let org: Usuario;
beforeAll(async () => {
  org = await criarUsuarioTeste('organizador');
});

it('F05-AC02 cancelar estorna os confirmados, cancela os pendentes e não toca nos demais', async () => {
  const { id } = await criarEventoTeste(org.id);
  const outro = await criarEventoTeste(org.id);
  const confirmados = [await criarIngressoTeste(id, 'confirmed'), await criarIngressoTeste(id, 'confirmed')];
  const pendentes = [await criarIngressoTeste(id, 'pending'), await criarIngressoTeste(id, 'pending')];
  const recusado = await criarIngressoTeste(id, 'declined');
  const alheio = await criarIngressoTeste(outro.id, 'confirmed');

  expect(await cancelarEvento(org.id, id)).toBe('cancelado');

  expect(await Promise.all(confirmados.map(statusDe))).toEqual(['refunded', 'refunded']);
  expect(await Promise.all(pendentes.map(statusDe))).toEqual(['cancelled', 'cancelled']);
  expect(await statusDe(recusado)).toBe('declined');
  expect(await statusDe(alheio)).toBe('confirmed');
  expect((await buscarEvento(pool, id))?.status).toBe('cancelado');
  expect((await buscarEvento(pool, outro.id))?.status).toBe('publicado');

  // Evento e ingressos mudam na mesma transação, portanto com o mesmo now().
  const { rows } = await pool.query(
    `SELECT count(*)::int AS n FROM ingressos i JOIN eventos e ON e.id = i.evento_id
     WHERE e.id = $1 AND i.atualizado_em = e.cancelado_em`,
    [id],
  );
  expect(rows[0].n).toBe(4);
});

it('F05-AC07 cancelarEvento recusa rascunho e deixa o evento como estava', async () => {
  const { id } = await criarEventoTeste(org.id, { status: 'rascunho' });
  expect(await cancelarEvento(org.id, id)).toBe('rascunho');
  expect((await buscarEvento(pool, id))?.status).toBe('rascunho');
});

it('F05-AC04 dois cancelamentos simultâneos: só um vale', async () => {
  const { id } = await criarEventoTeste(org.id);
  const resultados = await Promise.all([cancelarEvento(org.id, id), cancelarEvento(org.id, id)]);
  expect(resultados.sort()).toEqual(['cancelado', 'ja_cancelado']);
});

it('F05-AC09 cancelarEvento não encontra evento alheio, inexistente ou de id estranho', async () => {
  const outro = await criarUsuarioTeste('organizador');
  const { id } = await criarEventoTeste(org.id);
  for (const alvo of [id, 'evt_naoexiste000', "abc'--"]) {
    expect(await cancelarEvento(outro.id, alvo)).toBe('nao_encontrado');
  }
  expect((await buscarEvento(pool, id))?.status).toBe('publicado');
});
