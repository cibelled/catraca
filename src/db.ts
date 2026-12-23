import pg from 'pg';
import { config } from './config.js';

export type Consultavel = pg.Pool | pg.PoolClient;
export type Tx = pg.PoolClient;

export const pool: pg.Pool = new pg.Pool({
  connectionString: config.databaseUrl,
  max: 40,
  connectionTimeoutMillis: 10_000,
});

// Sem este ouvinte, a queda de uma conexão ociosa derrubaria o processo.
pool.on('error', (erro) => console.error(`conexão ociosa perdida: ${erro.message}`));

export async function transacao<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  const tx = await pool.connect();
  let quebrada = false;
  try {
    await tx.query('BEGIN');
    const resultado = await fn(tx);
    await tx.query('COMMIT');
    return resultado;
  } catch (erro) {
    // Se nem o ROLLBACK passa, a conexão é descartada em vez de voltar ao pool.
    await tx.query('ROLLBACK').catch(() => {
      quebrada = true;
    });
    throw erro;
  } finally {
    tx.release(quebrada);
  }
}
