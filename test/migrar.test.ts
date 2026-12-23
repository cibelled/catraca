import { expect, it } from 'vitest';
import { pool, transacao } from '../src/db.js';
import { migrar } from '../src/migrar.js';

async function contarMigracoes(): Promise<number> {
  const { rows } = await pool.query<{ n: number }>('select count(*)::int as n from migracoes');
  return rows[0]!.n;
}

it('migrações aplicadas no banco dos gates', async () => {
  expect(await contarMigracoes()).toBeGreaterThanOrEqual(1);
});

it('migrar de novo, mesmo em paralelo, não reaplica nada', async () => {
  const antes = await contarMigracoes();
  await Promise.all([migrar(), migrar()]);
  expect(await contarMigracoes()).toBe(antes);
});

it('transacao desfaz tudo e relança o erro', async () => {
  const nome = `teste-${Date.now()}`;
  await expect(
    transacao(async (tx) => {
      await tx.query('insert into migracoes (nome) values ($1)', [nome]);
      throw new Error('desistir');
    }),
  ).rejects.toThrow('desistir');
  const { rowCount } = await pool.query('select 1 from migracoes where nome = $1', [nome]);
  expect(rowCount).toBe(0);
});
