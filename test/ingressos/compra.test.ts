import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { Usuario } from '../../src/auth/tipos.js';
import { pool } from '../../src/db.js';
import { atualizarEvento } from '../../src/eventos/servico.js';
import { vagasOcupadas } from '../../src/eventos/vagas.js';
import * as codigo from '../../src/ingressos/codigo.js';
import { cartaoValido, comprarIngresso } from '../../src/ingressos/compra.js';
import { buscarIngresso, buscarIngressoPorCodigo } from '../../src/ingressos/repositorio.js';
import { FORM_VALIDO, criarEventoTeste } from '../apoio-eventos.js';
import { compradorDe, comprarTeste, contarIngressos, VINTE_RODADAS_MS } from '../apoio-ingressos.js';
import { criarUsuarioTeste } from '../apoio.js';

vi.mock('../../src/ingressos/codigo.js', { spy: true });

let org: Usuario;
let par: Usuario;
beforeAll(async () => {
  org = await criarUsuarioTeste('organizador');
  par = await criarUsuarioTeste('participante');
});
beforeEach(() => {
  vi.mocked(codigo.gerarCodigo).mockClear();
});

const APROVA = '4000000000000001';
const LENTO = '4000000000000003';

it('F03-AC07 20 rodadas de 30 compras simultâneas com lotação 5 vendem exatamente 5', async () => {
  for (let rodada = 0; rodada < 20; rodada++) {
    const { id } = await criarEventoTeste(org.id, { lotacao: 5 });
    let comprando = true;
    const amostras: number[] = [];
    const amostrar = async () => {
      while (comprando) {
        amostras.push(await vagasOcupadas(pool, id));
        await new Promise((pronto) => setTimeout(pronto, 5));
      }
    };
    const amostragem = amostrar();
    const resultados = await Promise.all(
      Array.from({ length: 30 }, () => comprarIngresso(id, compradorDe(par), LENTO)),
    );
    comprando = false;
    await amostragem;

    expect(resultados.filter((r) => r.ok)).toHaveLength(5);
    expect(resultados.filter((r) => !r.ok && r.motivo === 'sold_out')).toHaveLength(25);
    expect(await contarIngressos(id)).toBe(5);
    expect(await vagasOcupadas(pool, id)).toBe(5);
    expect(amostras.length).toBeGreaterThan(0);
    expect(Math.max(...amostras)).toBeLessThanOrEqual(5);
  }
}, VINTE_RODADAS_MS);

it('F03-AC07 a venda conta as vagas depois de esperar a trava', async () => {
  const { id } = await criarEventoTeste(org.id, { lotacao: 1 });
  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');
    await cliente.query('SELECT 1 FROM eventos WHERE id = $1 FOR UPDATE', [id]);
    const espera = comprarIngresso(id, compradorDe(par), LENTO);
    await new Promise((pronto) => setTimeout(pronto, 100));
    // A vaga some enquanto a compra espera a trava.
    await cliente.query(
      `INSERT INTO ingressos (id, evento_id, codigo, status, canal, comprador_email, preco_centavos, cartao_final)
       VALUES ($1, $2, $3, 'pending', 'api', 'x@example.com', 1000, '0001')`,
      [`tkt_${id.slice(4)}`, id, codigo.gerarCodigo()],
    );
    await cliente.query('COMMIT');
    expect(await espera).toEqual({ ok: false, motivo: 'sold_out' });
  } finally {
    cliente.release();
  }
});

it.each([['123'], ['400000000000001'], ['40000000000000011'], ['4000abcd00000001'], ['4000000000000001\n'], ['']])(
  'F03-AC08 comprarIngresso recusa o cartão %j sem gravar nada',
  async (cartao) => {
    const { id } = await criarEventoTeste(org.id);
    expect(await comprarIngresso(id, compradorDe(par), cartao)).toEqual({ ok: false, motivo: 'cartao_invalido' });
    expect(await contarIngressos(id)).toBe(0);
  },
);

it('F03-AC08 cartaoValido só aceita string de 16 dígitos', () => {
  expect(cartaoValido(APROVA)).toBe(true);
  for (const valor of [4000000000000001, null, undefined, [APROVA], '４000000000000001']) {
    expect(cartaoValido(valor)).toBe(false);
  }
});

it('F03-AC11 o preço fica gravado no ingresso e não acompanha a mudança do evento', async () => {
  const { id } = await criarEventoTeste(org.id, { precoCentavos: 10000 });
  const antes = await comprarTeste(id, par, APROVA);
  expect((await atualizarEvento(org.id, id, { ...FORM_VALIDO, lotacao: '5', preco: '150,00' })).ok).toBe(true);
  const depois = await comprarTeste(id, par, APROVA);
  expect((await buscarIngresso(pool, antes))?.precoCentavos).toBe(10000);
  expect((await buscarIngresso(pool, depois))?.precoCentavos).toBe(15000);
});

it('comprarIngresso grava o ingresso pendente e a resposta do gateway juntos', async () => {
  const { id } = await criarEventoTeste(org.id);
  const vitrine = await comprarIngresso(id, compradorDe(par), LENTO);
  const api = await comprarIngresso(id, { canal: 'api', email: 'x@example.com' }, '4000000000000002');
  if (!vitrine.ok || !api.ok) throw new Error('compra recusada');

  expect(vitrine.ingresso).toEqual({
    id: expect.stringMatching(/^tkt_[a-z0-9]{12}$/),
    eventoId: id,
    codigo: expect.stringMatching(/^[A-HJ-NP-Y2-9]{8}$/),
    status: 'pending',
    canal: 'vitrine',
    compradorId: par.id,
    compradorEmail: par.email,
    precoCentavos: 1000,
    checkInEm: null,
  });
  expect(api.ingresso).toMatchObject({ canal: 'api', compradorId: null, compradorEmail: 'x@example.com' });

  const { rows } = await pool.query(
    `SELECT r.aprovado, r.processada_em, i.cartao_final,
            extract(epoch FROM r.responder_em - i.criado_em)::float * 1000 AS atraso
     FROM respostas_gateway r JOIN ingressos i ON i.id = r.ingresso_id WHERE i.evento_id = $1 ORDER BY i.cartao_final`,
    [id],
  );
  expect(rows).toMatchObject([
    { aprovado: false, processada_em: null, cartao_final: '0002' },
    { aprovado: true, processada_em: null, cartao_final: '0003' },
  ]);
  // CATRACA_GATEWAY_ESCALA=0.01 nos gates.
  expect(rows[0].atraso).toBeGreaterThanOrEqual(19.9);
  expect(rows[0].atraso).toBeLessThanOrEqual(40.1);
  expect(rows[1].atraso).toBeGreaterThanOrEqual(309.9);
  expect(rows[1].atraso).toBeLessThanOrEqual(380.1);
});

it('comprarIngresso só vende evento publicado', async () => {
  const rascunho = await criarEventoTeste(org.id, { status: 'rascunho' });
  const cancelado = await criarEventoTeste(org.id, { status: 'cancelado' });
  for (const id of [rascunho.id, cancelado.id, 'evt_naoexiste000', 'x']) {
    expect(await comprarIngresso(id, compradorDe(par), APROVA)).toEqual({ ok: false, motivo: 'evento_indisponivel' });
    expect(await contarIngressos(id)).toBe(0);
  }
});

it('código repetido é trocado dentro da mesma compra; depois de 5 repetições nada é gravado', async () => {
  const { id } = await criarEventoTeste(org.id);
  const primeiro = (await buscarIngresso(pool, await comprarTeste(id, par, APROVA)))!;

  vi.mocked(codigo.gerarCodigo).mockClear().mockReturnValueOnce(primeiro.codigo).mockReturnValueOnce(primeiro.codigo);
  const segundo = (await buscarIngresso(pool, await comprarTeste(id, par, APROVA)))!;
  expect(codigo.gerarCodigo).toHaveBeenCalledTimes(3);
  expect(segundo.codigo).not.toBe(primeiro.codigo);

  for (let i = 0; i < 5; i++) vi.mocked(codigo.gerarCodigo).mockReturnValueOnce(primeiro.codigo);
  await expect(comprarTeste(id, par, APROVA)).rejects.toMatchObject({ code: '23505' });
  expect(await contarIngressos(id)).toBe(2);
});

it('buscarIngresso e buscarIngressoPorCodigo devolvem null para formato inválido ou inexistente', async () => {
  const { id } = await criarEventoTeste(org.id);
  const ingresso = (await buscarIngresso(pool, await comprarTeste(id, par, APROVA)))!;
  expect(await buscarIngressoPorCodigo(pool, ingresso.codigo)).toEqual(ingresso);
  for (const codigoRuim of [ingresso.codigo.toLowerCase(), `${ingresso.codigo} `, 'ZZZZZZZZ', '\0', '']) {
    expect(await buscarIngressoPorCodigo(pool, codigoRuim)).toBeNull();
  }
  for (const idRuim of ['tkt_naoexiste000', '123', '\0', "abc'--"]) expect(await buscarIngresso(pool, idRuim)).toBeNull();
});
