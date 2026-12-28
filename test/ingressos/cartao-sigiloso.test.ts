import { afterEach, expect, it, vi } from 'vitest';
import { montarApp } from '../../src/app.js';
import { pool } from '../../src/db.js';
import { iniciarWorkerGateway } from '../../src/ingressos/worker.js';
import { clienteNovo, criarEventoTeste } from '../apoio-eventos.js';
import { esperarStatusTeste } from '../apoio-ingressos.js';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

it('F03-AC12 o número do cartão não aparece no log nem no banco; ficam só os 4 últimos dígitos', async () => {
  vi.stubEnv('CATRACA_LOG', 'trace');
  const saida: string[] = [];
  const capturar = (texto: unknown) => {
    saida.push(String(texto));
    return true;
  };
  vi.spyOn(process.stdout, 'write').mockImplementation(capturar);
  vi.spyOn(process.stderr, 'write').mockImplementation(capturar);
  vi.spyOn(console, 'error').mockImplementation(capturar);

  const app = await montarApp();
  const org = await clienteNovo(app, 'organizador');
  const par = await clienteNovo(app, 'participante');
  const { id } = await criarEventoTeste(org.usuario.id, { lotacao: 1 });
  const parar = iniciarWorkerGateway(20);
  const status: number[] = [];
  let ingressoId = '';
  try {
    // Venda, esgotado e cartão inválido: os três caminhos recebem o número.
    for (const numeroCartao of ['4000000000000001', '4000000000000001', '40000000000000011']) {
      status.push((await par.post(`/eventos/${id}/comprar`, { numeroCartao })).statusCode);
    }
    ingressoId = (await pool.query('SELECT id FROM ingressos WHERE evento_id = $1', [id])).rows[0].id;
    await esperarStatusTeste(ingressoId, 'confirmed', 2000);
  } finally {
    await parar();
    await app.close();
    vi.restoreAllMocks();
  }

  expect(status).toEqual([303, 409, 422]);
  const log = saida.join('');
  expect(log).toContain(`/eventos/${id}/comprar`);
  expect(log).not.toContain('400000000000000');

  const { rows } = await pool.query(
    `SELECT i.cartao_final, i::text || r::text AS tudo
     FROM ingressos i JOIN respostas_gateway r ON r.ingresso_id = i.id WHERE i.id = $1`,
    [ingressoId],
  );
  expect(rows[0].cartao_final).toBe('0001');
  expect(rows[0].tudo).not.toContain('400000000000000');
});
