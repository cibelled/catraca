import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { montarApp } from '../../src/app.js';
import { pool } from '../../src/db.js';
import { vagasOcupadas } from '../../src/eventos/vagas.js';
import { comprarIngresso } from '../../src/ingressos/compra.js';
import { aplicarRespostaGateway } from '../../src/ingressos/gateway.js';
import { iniciarWorkerGateway } from '../../src/ingressos/worker.js';
import { clienteNovo, criarEventoTeste, type Cliente } from '../apoio-eventos.js';
import { compradorDe, comprarTeste, esperarStatusTeste, statusDe, VINTE_RODADAS_MS } from '../apoio-ingressos.js';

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
const RECUSA = '4000000000000002';

async function processada(id: string): Promise<boolean> {
  const { rows } = await pool.query('SELECT processada_em FROM respostas_gateway WHERE ingresso_id = $1', [id]);
  return rows[0].processada_em !== null;
}

it('F03-AC13 a resposta só vale uma vez e muda o ingresso pendente', async () => {
  const { id } = await criarEventoTeste(org.usuario.id);
  for (const [cartao, status] of [[APROVA, 'confirmed'], [RECUSA, 'declined']] as const) {
    const ingresso = await comprarTeste(id, par.usuario, cartao);
    expect(await aplicarRespostaGateway(ingresso)).toBe('aplicada');
    expect(await statusDe(ingresso)).toBe(status);
    expect(await processada(ingresso)).toBe(true);
    expect(await aplicarRespostaGateway(ingresso)).toBe('ignorada');
    expect(await statusDe(ingresso)).toBe(status);
  }
  expect(await aplicarRespostaGateway('tkt_naoexiste000')).toBe('inexistente');
});

it.each(['cancelled', 'refunded', 'declined'] as const)(
  'F03-AC13 resposta atrasada não muda ingresso %s',
  async (status) => {
    const { id } = await criarEventoTeste(org.usuario.id);
    const ingresso = await comprarTeste(id, par.usuario, APROVA);
    await pool.query('UPDATE ingressos SET status = $2 WHERE id = $1', [ingresso, status]);
    expect(await aplicarRespostaGateway(ingresso)).toBe('ignorada');
    expect(await statusDe(ingresso)).toBe(status);
    expect(await processada(ingresso)).toBe(true);
  },
);

it('F03-AC13 em evento cancelado a resposta não confirma nem ingresso ainda pendente', async () => {
  const { id } = await criarEventoTeste(org.usuario.id);
  const ingresso = await comprarTeste(id, par.usuario, APROVA);
  await pool.query(`UPDATE eventos SET status = 'cancelado' WHERE id = $1`, [id]);
  expect(await aplicarRespostaGateway(ingresso)).toBe('ignorada');
  expect(await statusDe(ingresso)).toBe('pending');
  expect(await processada(ingresso)).toBe(true);
});

it('F03-AC13 a trava do evento vem antes da do ingresso', async () => {
  const { id } = await criarEventoTeste(org.usuario.id);
  const ingresso = await comprarTeste(id, par.usuario, APROVA);
  const cliente = await pool.connect();
  let aplicacao: Promise<string>;
  try {
    await cliente.query('BEGIN');
    await cliente.query('SELECT 1 FROM eventos WHERE id = $1 FOR UPDATE', [id]);
    aplicacao = aplicarRespostaGateway(ingresso);
    await new Promise((pronto) => setTimeout(pronto, 100));
    // Parada na trava do evento, ela ainda não pode ter travado o ingresso nem a resposta.
    await cliente.query('SELECT 1 FROM ingressos WHERE id = $1 FOR UPDATE NOWAIT', [ingresso]);
    await cliente.query('SELECT 1 FROM respostas_gateway WHERE ingresso_id = $1 FOR UPDATE NOWAIT', [ingresso]);
  } finally {
    await cliente.query('ROLLBACK');
    cliente.release();
  }
  expect(await aplicacao).toBe('aplicada');
});

it('F03-AC15 20 rodadas de compras e respostas do gateway simultâneas, sem deadlock', async () => {
  for (let rodada = 0; rodada < 20; rodada++) {
    const { id } = await criarEventoTeste(org.usuario.id, { lotacao: 15 });
    // 10 pendentes de antes: metade vai liberar a vaga enquanto as compras novas disputam a trava.
    const anteriores = await Promise.all(
      Array.from({ length: 10 }, (_, i) => comprarTeste(id, par.usuario, i % 2 ? APROVA : RECUSA)),
    );
    const comprarEAplicar = async (i: number) => {
      const compra = await comprarIngresso(id, compradorDe(par.usuario), i % 2 ? APROVA : RECUSA);
      if (!compra.ok) return compra.motivo;
      return aplicarRespostaGateway(compra.ingresso.id);
    };
    // Um 40P01 rejeitaria a promessa e derrubaria o teste aqui.
    const resultados = await Promise.all([
      ...anteriores.map(aplicarRespostaGateway),
      ...Array.from({ length: 30 }, (_, i) => comprarEAplicar(i)),
    ]);
    expect(resultados.slice(0, 10).every((r) => r === 'aplicada')).toBe(true);
    expect(resultados.slice(10).every((r) => r === 'aplicada' || r === 'sold_out')).toBe(true);
    expect(await vagasOcupadas(pool, id)).toBeLessThanOrEqual(15);
  }
}, VINTE_RODADAS_MS);

it('F03-AC17 resposta vencida com o worker parado é aplicada quando ele volta', async () => {
  const { id } = await criarEventoTeste(org.usuario.id);
  await iniciarWorkerGateway(20)();
  const rapido = await comprarTeste(id, par.usuario, APROVA);
  const lento = await comprarTeste(id, par.usuario, '4000000000000003');
  await new Promise((pronto) => setTimeout(pronto, 150));
  expect(await statusDe(rapido)).toBe('pending');

  const parar = iniciarWorkerGateway(20);
  try {
    await esperarStatusTeste(rapido, 'confirmed', 2000);
    await esperarStatusTeste(lento, 'confirmed', 2000);
  } finally {
    await parar();
  }
  expect(await processada(rapido)).toBe(true);
  expect(await processada(lento)).toBe(true);
});

it('o worker sobrevive a uma falha na consulta do lote', async () => {
  const { id } = await criarEventoTeste(org.usuario.id);
  const ingresso = await comprarTeste(id, par.usuario, APROVA);
  const erros = vi.spyOn(console, 'error').mockImplementation(() => {});
  const consulta = vi.spyOn(pool, 'query').mockImplementationOnce(() => Promise.reject(new Error('banco fora')));
  const parar = iniciarWorkerGateway(20);
  try {
    await vi.waitFor(() => expect(erros).toHaveBeenCalledWith(expect.stringContaining('banco fora')));
    await esperarStatusTeste(ingresso, 'confirmed', 2000);
  } finally {
    await parar();
    consulta.mockRestore();
    erros.mockRestore();
  }
});
