import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { Usuario } from '../../src/auth/tipos.js';
import { montarApp } from '../../src/app.js';
import { pool } from '../../src/db.js';
import { vagasOcupadas } from '../../src/eventos/vagas.js';
import { comprarIngresso } from '../../src/ingressos/compra.js';
import { criarEventoTeste } from '../apoio-eventos.js';
import { compradorDe, contarIngressos, VINTE_RODADAS_MS } from '../apoio-ingressos.js';
import { criarUsuarioTeste } from '../apoio.js';
import { APROVA, comprarApi } from './apoio-api.js';

let app: FastifyInstance;
let org: Usuario;
let par: Usuario;
beforeAll(async () => {
  app = await montarApp();
  org = await criarUsuarioTeste('organizador');
  par = await criarUsuarioTeste('participante');
});
afterAll(() => app.close());

const vezes = <T>(n: number, fn: (i: number) => Promise<T>) => Array.from({ length: n }, (_, i) => fn(i));

it('F04-AC09 20 rodadas de 30 compras simultâneas com lotação 5 dão cinco 202 e vinte e cinco 409', async () => {
  for (let rodada = 0; rodada < 20; rodada++) {
    const { id } = await criarEventoTeste(org.id, { lotacao: 5 });
    const respostas = await Promise.all(vezes(30, (i) => comprarApi(app, id, APROVA, `carga${i}@example.com`)));
    const contagem = (status: number) => respostas.filter((r) => r.statusCode === status).length;
    expect([contagem(202), contagem(409)]).toEqual([5, 25]);
    expect(await contarIngressos(id)).toBe(5);
  }
}, VINTE_RODADAS_MS);

it('X-F03-F04-04 15 compras da vitrine e 15 da API simultâneas ocupam exatamente 5 vagas', async () => {
  for (let rodada = 0; rodada < 20; rodada++) {
    const { id } = await criarEventoTeste(org.id, { lotacao: 5 });
    const [vitrine, daApi] = await Promise.all([
      Promise.all(vezes(15, () => comprarIngresso(id, compradorDe(par), APROVA))),
      Promise.all(vezes(15, () => comprarApi(app, id, APROVA))),
    ]);
    const vendidas = vitrine.filter((r) => r.ok).length + daApi.filter((r) => r.statusCode === 202).length;
    const recusadas =
      vitrine.filter((r) => !r.ok && r.motivo === 'sold_out').length +
      daApi.filter((r) => r.statusCode === 409).length;
    expect([vendidas, recusadas]).toEqual([5, 25]);
    expect(await vagasOcupadas(pool, id)).toBe(5);
  }
}, VINTE_RODADAS_MS);
