import { pool } from '../src/db.js';
import { migrar } from '../src/migrar.js';

/** Prepara o banco descartável dos gates uma vez, antes de todos os arquivos de teste. */
export default async function preparar(): Promise<void> {
  await migrar();
  await pool.end();
}
