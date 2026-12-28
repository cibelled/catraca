import { expect, it } from 'vitest';
import { pool } from '../../src/db.js';

it('F03-AC10 a coluna codigo tem restrição UNIQUE', async () => {
  const { rows } = await pool.query(
    `SELECT pg_get_constraintdef(oid) AS definicao FROM pg_constraint
     WHERE conrelid = 'ingressos'::regclass AND contype = 'u'`,
  );
  expect(rows).toEqual([{ definicao: 'UNIQUE (codigo)' }]);
});
