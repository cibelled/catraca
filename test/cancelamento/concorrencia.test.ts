import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { montarApp } from '../../src/app.js';
import { cancelarEvento } from '../../src/cancelamento/servico.js';
import { pool } from '../../src/db.js';
import { vagasOcupadas } from '../../src/eventos/vagas.js';
import { comprarIngresso } from '../../src/ingressos/compra.js';
import { aplicarRespostaGateway } from '../../src/ingressos/gateway.js';
import { iniciarWorkerGateway } from '../../src/ingressos/worker.js';
import { clienteNovo, criarEventoTeste, type Cliente } from '../apoio-eventos.js';
import { VINTE_RODADAS_MS, compradorDe, comprarTeste } from '../apoio-ingressos.js';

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

it('F05-AC08 20 rodadas de cancelamento no meio de 30 compras e respostas do gateway, sem deadlock', async () => {
  for (let rodada = 0; rodada < 20; rodada++) {
    const { id } = await criarEventoTeste(org.usuario.id, { lotacao: 40 });
    const pendentes = await Promise.all([1, 2, 3].map(() => comprarTeste(id, par.usuario, APROVA)));

    const comprar = () =>
      comprarIngresso(id, compradorDe(par.usuario), APROVA).then(async (r) => {
        if (r.ok) await aplicarRespostaGateway(r.ingresso.id);
        return r.ok ? 'comprou' : r.motivo;
      });
    // Um 40P01 em qualquer das operações rejeitaria o Promise.all.
    const [cancelamento, compras] = await Promise.all([
      // Cada rodada cancela num ponto diferente da rajada.
      new Promise((pronto) => setTimeout(pronto, rodada * 2)).then(() => cancelarEvento(org.usuario.id, id)),
      Promise.all(Array.from({ length: 30 }, comprar)),
      Promise.all(pendentes.map(aplicarRespostaGateway)),
    ]);

    expect(cancelamento).toBe('cancelado');
    expect(compras.filter((c) => c !== 'comprou' && c !== 'evento_indisponivel')).toEqual([]);
    expect(await vagasOcupadas(pool, id)).toBe(0);
  }
}, VINTE_RODADAS_MS);

it('F05-AC08 pela web, com o worker ligado, a rajada só responde 303 ou 404', async () => {
  const pararWorker = iniciarWorkerGateway(20);
  try {
    const { id } = await criarEventoTeste(org.usuario.id, { lotacao: 40 });
    const respostas = await Promise.all(
      Array.from({ length: 31 }, (_, i) =>
        i === 15
          ? org.post(`/organizador/eventos/${id}/cancelar`)
          : par.post(`/eventos/${id}/comprar`, { numeroCartao: APROVA }),
      ),
    );
    expect(respostas[15]!.statusCode).toBe(303);
    expect(respostas.filter((r) => ![303, 404].includes(r.statusCode))).toEqual([]);
    await new Promise((pronto) => setTimeout(pronto, 100)); // as respostas vencem em até 40 ms
    expect(await vagasOcupadas(pool, id)).toBe(0);
  } finally {
    await pararWorker();
  }
});
