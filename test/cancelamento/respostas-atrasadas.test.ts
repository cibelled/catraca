import { beforeAll, expect, it } from 'vitest';
import type { Usuario } from '../../src/auth/tipos.js';
import { cancelarEvento } from '../../src/cancelamento/servico.js';
import { pool } from '../../src/db.js';
import { aplicarRespostaGateway } from '../../src/ingressos/gateway.js';
import { criarEventoTeste } from '../apoio-eventos.js';
import { VINTE_RODADAS_MS, comprarTeste, statusDe } from '../apoio-ingressos.js';
import { criarUsuarioTeste } from '../apoio.js';

let org: Usuario;
let par: Usuario;
beforeAll(async () => {
  org = await criarUsuarioTeste('organizador');
  par = await criarUsuarioTeste('participante');
});

const APROVA = '4000000000000001';

it('F05-AC03 resposta do gateway depois do cancelamento é processada e não muda o status', async () => {
  const { id } = await criarEventoTeste(org.id);
  const ingressos = [
    await comprarTeste(id, par, '4000000000000003'),
    await comprarTeste(id, par, '4000000000000004'),
  ];
  expect(await cancelarEvento(org.id, id)).toBe('cancelado');

  for (const ingresso of ingressos) {
    expect(await aplicarRespostaGateway(ingresso)).toBe('ignorada');
    expect(await statusDe(ingresso)).toBe('cancelled');
  }
  const { rows } = await pool.query(
    'SELECT count(*)::int AS n FROM respostas_gateway WHERE ingresso_id = ANY($1) AND processada_em IS NOT NULL',
    [ingressos],
  );
  expect(rows[0].n).toBe(2);
});

it('X-F03-F05-02 20 rodadas de aprovação e cancelamento simultâneos terminam em estornado ou cancelado', async () => {
  for (let rodada = 0; rodada < 20; rodada++) {
    const { id } = await criarEventoTeste(org.id);
    const ingresso = await comprarTeste(id, par, APROVA);
    const cancelar = () => cancelarEvento(org.id, id);
    const aprovar = () => aplicarRespostaGateway(ingresso);

    // Alterna quem sai na frente, para as duas ordens disputarem a trava.
    const [cancelamento, resposta] =
      rodada % 2 === 0
        ? await Promise.all([cancelar(), aprovar()])
        : await Promise.all([aprovar(), cancelar()]).then(([r, c]) => [c, r] as const);

    expect(cancelamento).toBe('cancelado');
    // Quem pegou a trava primeiro decide: aprovado e então estornado, ou cancelado e a resposta ignorada.
    expect(await statusDe(ingresso)).toBe(resposta === 'aplicada' ? 'refunded' : 'cancelled');
  }
}, VINTE_RODADAS_MS);
