import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { montarApp } from '../../src/app.js';
import { pool } from '../../src/db.js';
import { buscarEvento } from '../../src/eventos/repositorio.js';
import { atualizarEvento } from '../../src/eventos/servico.js';
import { vagasOcupadas } from '../../src/eventos/vagas.js';
import { comprarIngresso } from '../../src/ingressos/compra.js';
import { aplicarRespostaGateway } from '../../src/ingressos/gateway.js';
import { FORM_VALIDO, avisoDe, clienteNovo, criarEventoTeste, type Cliente } from '../apoio-eventos.js';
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
const LENTO = '4000000000000004';

it('X-F02-F03-02 a lotação não fica abaixo de 1 confirmado + 1 pendente; aumentar reabre a venda', async () => {
  const { id } = await criarEventoTeste(org.usuario.id, { lotacao: 2 });
  await aplicarRespostaGateway(await comprarTeste(id, par.usuario, APROVA));
  await comprarTeste(id, par.usuario, LENTO);
  const editar = (lotacao: string) => org.post(`/organizador/eventos/${id}`, { ...FORM_VALIDO, lotacao });

  const recusada = await editar('1');
  expect(recusada.statusCode).toBe(422);
  expect(avisoDe(recusada)).toBe('Lotação não pode ser menor que as vagas ocupadas');
  expect((await buscarEvento(pool, id))?.lotacao).toBe(2);
  expect((await app.inject(`/eventos/${id}`)).body).not.toContain('<form id="comprar"');

  expect((await editar('3')).statusCode).toBe(303);
  expect((await app.inject(`/eventos/${id}`)).body).toContain('<form id="comprar"');
});

it('X-F02-F03-03 trocar o preço na página de gestão só vale para as compras seguintes', async () => {
  const { id } = await criarEventoTeste(org.usuario.id, { precoCentavos: 10000 });
  const comprar = () => par.post(`/eventos/${id}/comprar`, { numeroCartao: APROVA });
  expect((await comprar()).statusCode).toBe(303);
  const edicao = await org.post(`/organizador/eventos/${id}`, { ...FORM_VALIDO, lotacao: '5', preco: '150,00' });
  expect(edicao.statusCode).toBe(303);
  expect((await comprar()).statusCode).toBe(303);

  const { rows } = await pool.query(
    'SELECT preco_centavos AS preco FROM ingressos WHERE evento_id = $1 ORDER BY criado_em',
    [id],
  );
  expect(rows).toEqual([{ preco: 10000 }, { preco: 15000 }]);
});

it('X-F02-F03-04 20 rodadas de edições de lotação e 30 compras simultâneas nunca vendem além da lotação', async () => {
  for (let rodada = 0; rodada < 20; rodada++) {
    const { id } = await criarEventoTeste(org.usuario.id, { lotacao: 5 });
    // Edições espalhadas entre as compras na fila da trava. Um 40P01 rejeitaria a promessa.
    const operacoes = Array.from({ length: 40 }, (_, i) =>
      i % 4 === 3
        ? atualizarEvento(org.usuario.id, id, { ...FORM_VALIDO, lotacao: i % 8 === 3 ? '3' : '5' }).then((r) =>
            r.ok ? 'editou' : r.status,
          )
        : comprarIngresso(id, compradorDe(par.usuario), APROVA).then((r) => (r.ok ? 'comprou' : r.motivo)),
    );
    const resultados = await Promise.all(operacoes);
    expect(resultados.filter((r) => !['editou', 422, 'comprou', 'sold_out'].includes(r))).toEqual([]);

    const ocupadas = await vagasOcupadas(pool, id);
    expect(ocupadas).toBe(resultados.filter((r) => r === 'comprou').length);
    expect(ocupadas).toBeGreaterThanOrEqual(3);
    expect(ocupadas).toBeLessThanOrEqual((await buscarEvento(pool, id))!.lotacao);
  }
}, VINTE_RODADAS_MS);
