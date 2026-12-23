import { expect, it } from 'vitest';
import { pool } from '../src/db.js';
import { semear } from '../src/seed.js';

const EMAILS = ['org.a@example.com', 'org.b@example.com', 'participante@example.com'];

it('F01-AC02 seed idempotente', async () => {
  const contas = () =>
    pool.query('select id, nome, email, papel from usuarios where email = any($1) order by email', [EMAILS]);

  await semear();
  const primeira = (await contas()).rows;
  await semear();

  expect(primeira.map(({ nome, papel }) => [nome, papel])).toEqual([
    ['Organizador A', 'organizador'],
    ['Organizador B', 'organizador'],
    ['Participante Seed', 'participante'],
  ]);
  expect((await contas()).rows).toEqual(primeira);
});
