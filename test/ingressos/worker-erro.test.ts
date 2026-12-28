import { afterEach, expect, it, vi } from 'vitest';
import { pool } from '../../src/db.js';
import * as gateway from '../../src/ingressos/gateway.js';
import { iniciarWorkerGateway } from '../../src/ingressos/worker.js';
import { criarEventoTeste } from '../apoio-eventos.js';
import { comprarTeste, esperarStatusTeste, statusDe } from '../apoio-ingressos.js';
import { criarUsuarioTeste } from '../apoio.js';

vi.mock('../../src/ingressos/gateway.js', async (importarOriginal) => {
  const original = await importarOriginal<typeof gateway>();
  return { ...original, aplicarRespostaGateway: vi.fn(original.aplicarRespostaGateway) };
});

let parar: (() => Promise<void>) | undefined;
afterEach(async () => {
  await parar?.();
  vi.restoreAllMocks();
});

it('F03-AC17 worker continua depois de erro', async () => {
  const org = await criarUsuarioTeste('organizador');
  const par = await criarUsuarioTeste('participante');
  const { id } = await criarEventoTeste(org.id);
  const ingressos: string[] = [];
  for (let i = 0; i < 3; i++) ingressos.push(await comprarTeste(id, par, '4000000000000001'));
  // Todas vencidas, nesta ordem; a que vai falhar fica no meio.
  for (const [i, ingresso] of ingressos.entries()) {
    await pool.query(
      `UPDATE respostas_gateway SET responder_em = now() - make_interval(secs => $2) WHERE ingresso_id = $1`,
      [ingresso, 10 - i],
    );
  }
  const escolhido = ingressos[1]!;

  const { aplicarRespostaGateway: original } =
    await vi.importActual<typeof gateway>('../../src/ingressos/gateway.js');
  const statusNaChamada: (string | undefined)[] = [];
  vi.mocked(gateway.aplicarRespostaGateway).mockImplementation(async (ingressoId) => {
    if (ingressoId === escolhido) {
      statusNaChamada.push(await statusDe(ingressoId));
      if (statusNaChamada.length === 1) throw new Error('erro simulado');
    }
    return original(ingressoId);
  });
  const erros = vi.spyOn(console, 'error').mockImplementation(() => {});

  parar = iniciarWorkerGateway(20);
  for (const ingresso of ingressos) await esperarStatusTeste(ingresso, 'confirmed', 2000);

  // Na segunda chamada ele ainda estava pendente: a primeira não mudou nada.
  expect(statusNaChamada.slice(0, 2)).toEqual(['pending', 'pending']);
  const { rows } = await pool.query(
    'SELECT count(*)::int AS n FROM respostas_gateway WHERE ingresso_id = ANY($1) AND processada_em IS NOT NULL',
    [ingressos],
  );
  expect(rows[0].n).toBe(3);
  expect(erros).toHaveBeenCalledTimes(1);
  expect(erros.mock.calls[0]![0]).toContain(escolhido);
  expect(erros.mock.calls[0]![0]).toContain('erro simulado');

  const quarta = await comprarTeste(id, par, '4000000000000002');
  await esperarStatusTeste(quarta, 'declined', 2000);
});
