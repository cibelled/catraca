import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { montarApp } from '../../src/app.js';
import { pool } from '../../src/db.js';
import { buscarIngresso } from '../../src/ingressos/repositorio.js';
import { ROTULO_STATUS, type StatusIngresso } from '../../src/ingressos/tipos.js';
import { comprarIngresso } from '../../src/ingressos/compra.js';
import { clienteNovo, criarEventoTeste, type Cliente } from '../apoio-eventos.js';
import { comprarTeste } from '../apoio-ingressos.js';
import { novoId } from '../../src/ids.js';

let app: FastifyInstance;
let org: Cliente;
beforeAll(async () => {
  app = await montarApp();
  org = await clienteNovo(app, 'organizador');
});
afterAll(() => app.close());

const LENTO = '4000000000000003';
const linhas = (body: string) => body.split('\n').filter((linha) => linha.includes('data-ingresso='));

it('F03-AC09 mostra evento, rótulo e código de cada ingresso, os mais recentes primeiro', async () => {
  const par = await clienteNovo(app, 'participante');
  const { id } = await criarEventoTeste(org.usuario.id, { nome: 'Show\n<b> & Cia', lotacao: 10 });
  const esperadas: string[] = [];
  for (const [status, rotulo] of Object.entries(ROTULO_STATUS) as [StatusIngresso, string][]) {
    const ingressoId = await comprarTeste(id, par.usuario, LENTO);
    await pool.query('UPDATE ingressos SET status = $2 WHERE id = $1', [ingressoId, status]);
    const { codigo } = (await buscarIngresso(pool, ingressoId))!;
    esperadas.unshift(
      `<tr data-ingresso="${ingressoId}"><td class="evento">Show &lt;b&gt; &amp; Cia</td><td class="status">${rotulo}</td><td class="codigo">${codigo}</td></tr>`,
    );
  }
  expect(esperadas.map((l) => /class="status">([^<]*)/.exec(l)![1])).toEqual([
    'estornado',
    'cancelado',
    'recusado',
    'confirmado',
    'pendente',
  ]);
  expect(linhas((await par.get('/meus-ingressos')).body)).toEqual(esperadas);
});

it('F03-AC09 outro participante não vê, e compra pela API com o mesmo e-mail também não aparece', async () => {
  const par = await clienteNovo(app, 'participante');
  const outro = await clienteNovo(app, 'participante');
  const { id } = await criarEventoTeste(org.usuario.id);
  const ingressoId = await comprarTeste(id, par.usuario, LENTO);
  expect((await comprarIngresso(id, { canal: 'api', email: par.usuario.email }, LENTO)).ok).toBe(true);

  expect(linhas((await par.get('/meus-ingressos')).body)).toEqual([expect.stringContaining(ingressoId)]);
  const alheio = (await outro.get('/meus-ingressos')).body;
  expect(linhas(alheio)).toEqual([]);
  expect(alheio).toContain('Nenhum ingresso');
});

it('X-F01-F03-01 conta criada no cadastro compra, vê o ingresso e, ao sair, perde o acesso', async () => {
  const { id, nome } = await criarEventoTeste(org.usuario.id);
  const enviar = (url: string, campos: Record<string, string>, cookie = '') =>
    app.inject({
      method: 'POST',
      url,
      headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
      payload: new URLSearchParams(campos).toString(),
    });

  const cadastro = await enviar('/cadastro', { nome: 'Nova', email: `${novoId('usr')}@example.com`, senha: 'segredo' });
  expect(cadastro.statusCode).toBe(303);
  const cookie = `${cadastro.cookies[0]!.name}=${cadastro.cookies[0]!.value}`;

  expect((await enviar(`/eventos/${id}/comprar`, { numeroCartao: LENTO }, cookie)).statusCode).toBe(303);
  const { body } = await app.inject({ url: '/meus-ingressos', headers: { cookie } });
  expect(linhas(body)).toEqual([
    expect.stringMatching(new RegExp(`>${nome}</td><td class="status">pendente</td><td class="codigo">[A-HJ-NP-Y2-9]{8}<`)),
  ]);

  expect((await enviar('/sair', {}, cookie)).statusCode).toBe(303);
  const fora = await app.inject({ url: '/meus-ingressos', headers: { cookie } });
  expect(fora.statusCode).toBe(303);
  expect(fora.headers.location).toBe('/entrar');
});
