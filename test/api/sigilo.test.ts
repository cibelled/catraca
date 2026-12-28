import { afterEach, expect, it, vi } from 'vitest';
import { montarApp } from '../../src/app.js';
import { pool } from '../../src/db.js';
import { clienteNovo, criarEventoTeste } from '../apoio-eventos.js';
import { APROVA, comprarApi, enviarCompra, urlDeCompra } from './apoio-api.js';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

it('F04-AC10 o número do cartão não aparece no log nem no banco', async () => {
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
  const { id } = await criarEventoTeste(org.usuario.id, { lotacao: 1 });
  const status: number[] = [];
  try {
    // Venda, esgotado, cartão inválido e JSON malformado: todos os caminhos recebem o número.
    for (const cartao of [APROVA, APROVA, `${APROVA}1`]) status.push((await comprarApi(app, id, cartao)).statusCode);
    status.push((await enviarCompra(app, id, `{"cardNumber":${APROVA}x`)).statusCode);
  } finally {
    await app.close();
    vi.restoreAllMocks();
  }

  expect(status).toEqual([202, 409, 422, 422]);
  const log = saida.join('');
  expect(log).toContain(urlDeCompra(id));
  expect(log).not.toContain('400000000000000');

  const { rows } = await pool.query(
    `SELECT i.cartao_final, i::text || r::text AS tudo
     FROM ingressos i JOIN respostas_gateway r ON r.ingresso_id = i.id WHERE i.evento_id = $1`,
    [id],
  );
  expect(rows).toHaveLength(1);
  expect(rows[0].cartao_final).toBe('0001');
  expect(rows[0].tudo).not.toContain('400000000000000');
});

it('F04-AC11 compra pela API com o e-mail de um participante não entra em Meus ingressos', async () => {
  const app = await montarApp();
  const org = await clienteNovo(app, 'organizador');
  const par = await clienteNovo(app, 'participante');
  const { id } = await criarEventoTeste(org.usuario.id);
  const compra = await comprarApi(app, id, APROVA, par.usuario.email);
  expect(compra.statusCode).toBe(202);

  const { ticketId } = compra.json();
  expect((await par.get('/meus-ingressos')).body).not.toContain(ticketId);
  const { rows } = await pool.query('SELECT comprador_id, comprador_email FROM ingressos WHERE id = $1', [ticketId]);
  expect(rows).toEqual([{ comprador_id: null, comprador_email: par.usuario.email }]);
  await app.close();
});
