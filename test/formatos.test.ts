import { expect, it } from 'vitest';
import { formatarDataHora, formatarReais } from '../src/web/formatos.js';

it.each([
  [35000, 'R$ 350,00'],
  [123456, 'R$ 1.234,56'],
  [0, 'R$ 0,00'],
  [5, 'R$ 0,05'],
  [99999, 'R$ 999,99'],
  [2147483647, 'R$ 21.474.836,47'],
])('formatarReais(%i) é %s, com espaço comum', (centavos, texto) => {
  expect(formatarReais(centavos)).toBe(texto);
  expect(formatarReais(centavos).charCodeAt(2)).toBe(0x20);
});

it('formatarDataHora mostra o horário de São Paulo', () => {
  expect(formatarDataHora(new Date('2027-01-15T23:00:00Z'))).toBe('15/01/2027 20:00');
  expect(formatarDataHora(new Date('2027-07-01T02:59:00Z'))).toBe('30/06/2027 23:59');
  expect(formatarDataHora(new Date('2027-07-01T03:05:00Z'))).toBe('01/07/2027 00:05');
});
