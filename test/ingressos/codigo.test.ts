import { expect, it } from 'vitest';
import { pool } from '../../src/db.js';
import { gerarCodigo } from '../../src/ingressos/codigo.js';

it('F03-AC10 a coluna codigo tem restrição UNIQUE', async () => {
  const { rows } = await pool.query(
    `SELECT pg_get_constraintdef(oid) AS definicao FROM pg_constraint
     WHERE conrelid = 'ingressos'::regclass AND contype = 'u'`,
  );
  expect(rows).toEqual([{ definicao: 'UNIQUE (codigo)' }]);
});

it('F03-AC10 100.000 códigos gerados casam com o formato', () => {
  const codigos = Array.from({ length: 100_000 }, gerarCodigo);
  expect(codigos.filter((codigo) => !/^[A-HJ-NP-Y2-9]{8}$/.test(codigo))).toEqual([]);
  // O alfabeto inteiro aparece: 31 símbolos.
  expect(new Set(codigos.join('')).size).toBe(31);
});
