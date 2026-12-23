import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pool } from './db.js';

const PASTA = join(import.meta.dirname, 'migracoes');
const TRAVA = 4242;

/** Aplica, em ordem de nome, as migrações que ainda não rodaram. */
export async function migrar(): Promise<void> {
  const arquivos = (await readdir(PASTA)).filter((nome) => nome.endsWith('.sql')).sort();
  const db = await pool.connect();
  try {
    await db.query('SELECT pg_advisory_lock($1)', [TRAVA]);
    await db.query(
      `CREATE TABLE IF NOT EXISTS migracoes (
         nome text PRIMARY KEY,
         aplicada_em timestamptz NOT NULL DEFAULT now()
       )`,
    );
    const { rows } = await db.query<{ nome: string }>('SELECT nome FROM migracoes');
    const aplicadas = new Set(rows.map((linha) => linha.nome));

    for (const nome of arquivos.filter((arquivo) => !aplicadas.has(arquivo))) {
      const sql = await readFile(join(PASTA, nome), 'utf8');
      await db.query('BEGIN');
      await db.query(sql);
      await db.query('INSERT INTO migracoes (nome) VALUES ($1)', [nome]);
      await db.query('COMMIT');
    }
  } finally {
    // Fecha a conexão: isso solta a trava e desfaz uma transação que tenha falhado.
    db.release(true);
  }
}
