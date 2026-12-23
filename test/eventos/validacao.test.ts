import { expect, it } from 'vitest';
import { dataParaCampo, validarEvento, type FormEvento } from '../../src/eventos/validacao.js';

const AGORA = new Date('2027-01-10T15:00:00-03:00');
const BASE: FormEvento = { nome: 'Show', iniciaEm: '2027-02-10T20:00', local: 'Bar', lotacao: '2', preco: '100,00' };
const validar = (campos: Partial<FormEvento>) => validarEvento({ ...BASE, ...campos }, AGORA);

const CAMPOS = 'Preencha todos os campos';
const DATA = 'Data de início deve estar no futuro';
const LOTACAO = 'Lotação deve ser um número inteiro maior ou igual a 1';
const PRECO = 'Preço deve ser maior que zero';

it('F02-AC02 validação: ontem e o instante atual são recusados; um minuto depois passa', () => {
  for (const iniciaEm of ['2027-01-09T20:00', '2027-01-10T15:00', '2027-01-10T15:00:00']) {
    expect(validar({ iniciaEm })).toEqual({ ok: false, erro: DATA });
  }
  expect(validar({ iniciaEm: '2027-01-10T15:01' }).ok).toBe(true);
});

it('F02-AC02 validação: a data é lida no horário de São Paulo e volta igual ao campo', () => {
  const resultado = validar({ iniciaEm: '2027-02-10T23:30' });
  if (!resultado.ok) throw new Error(resultado.erro);
  expect(resultado.dados.iniciaEm.toISOString()).toBe('2027-02-11T02:30:00.000Z');
  expect(dataParaCampo(resultado.dados.iniciaEm)).toBe('2027-02-10T23:30');
});

it.each(['0', '1,5', '', '-1', '1.5', '1e3', 'dois', '2147483648'])('F02-AC03 lotação "%s" recusada', (lotacao) => {
  expect(validar({ lotacao })).toEqual({ ok: false, erro: LOTACAO });
});

it.each(['0', '-1', '', '0,00', '1,234', '1.000,00', 'grátis', '21474836,48'])('F02-AC03 preço "%s" recusado', (preco) => {
  expect(validar({ preco })).toEqual({ ok: false, erro: PRECO });
});

it.each([
  { nome: '' }, { nome: '   ' }, { local: '' }, { local: ' ' }, { iniciaEm: '' },
  { iniciaEm: '10/02/2027 20:00' }, { iniciaEm: '2027-02-31T20:00' }, { iniciaEm: '2027-02-10T24:00' },
])('F02-AC03 campo vazio ou data malformada: %j', (campos) => {
  expect(validar(campos)).toEqual({ ok: false, erro: CAMPOS });
});

it.each([
  ['100', 10000], ['100,00', 10000], ['100.00', 10000], ['0,5', 50], ['19,99', 1999], ['21474836,47', 2147483647],
])('F02-AC03 preço "%s" aceito', (preco, precoCentavos) => {
  expect(validar({ preco, nome: ' Show ' })).toMatchObject({ ok: true, dados: { nome: 'Show', precoCentavos } });
});

it('F02-AC03 só a primeira falha aparece, na ordem campos, data, lotação, preço', () => {
  const ruim = { nome: '', iniciaEm: '2020-01-01T20:00', lotacao: '0', preco: '0' };
  expect(validar(ruim)).toEqual({ ok: false, erro: CAMPOS });
  expect(validar({ ...ruim, nome: 'Show' })).toEqual({ ok: false, erro: DATA });
  expect(validar({ lotacao: '0', preco: '0' })).toEqual({ ok: false, erro: LOTACAO });
});
