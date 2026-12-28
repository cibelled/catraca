import { afterEach, expect, it, vi } from 'vitest';
import { sortearResposta } from '../../src/ingressos/gateway.js';

afterEach(() => vi.unstubAllEnvs());

const CARTOES = [
  ['4000000000000001', true, 2000, 4000],
  ['4000000000000002', false, 2000, 4000],
  ['4000000000000009', false, 2000, 4000],
  ['4000000000000003', true, 31000, 38000],
  ['4000000000000004', false, 31000, 38000],
] as const;

it.each(CARTOES)('F03-AC04 10.000 sorteios de %s: aprovado=%s, atraso em [%i, %i] ms', (cartao, aprovado, min, max) => {
  const sorteios = Array.from({ length: 10_000 }, () => sortearResposta(cartao, { escala: 1 }));
  expect(sorteios.every((s) => s.aprovado === aprovado)).toBe(true);
  const atrasos = sorteios.map((s) => s.atrasoMs);
  expect(Math.min(...atrasos)).toBeGreaterThanOrEqual(min);
  expect(Math.max(...atrasos)).toBeLessThanOrEqual(max);
  // Uniforme: a média de 10.000 sorteios fica perto do meio da faixa.
  const media = atrasos.reduce((a, b) => a + b, 0) / atrasos.length;
  expect(Math.abs(media - (min + max) / 2)).toBeLessThan((max - min) * 0.05);
});

it('F03-AC04 sem CATRACA_GATEWAY_ESCALA vale o atraso da tabela; com ela, o atraso encolhe', () => {
  const aleatorio = () => 0.5;
  for (const vazio of [undefined, '', 'x', '0']) {
    vi.stubEnv('CATRACA_GATEWAY_ESCALA', vazio);
    expect(sortearResposta('4000000000000001', { aleatorio }).atrasoMs).toBe(3000);
    expect(sortearResposta('4000000000000004', { aleatorio }).atrasoMs).toBe(34500);
  }
  vi.stubEnv('CATRACA_GATEWAY_ESCALA', '0.01');
  expect(sortearResposta('4000000000000001', { aleatorio }).atrasoMs).toBeCloseTo(30);
});
