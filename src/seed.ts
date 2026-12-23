import { gerarHash } from './auth/senhas.js';
import type { Papel } from './auth/tipos.js';
import { pool } from './db.js';
import { novoId } from './ids.js';

const CONTAS: { nome: string; email: string; senha: string; papel: Papel }[] = [
  { nome: 'Organizador A', email: 'org.a@example.com', senha: 'catraca-org-a', papel: 'organizador' },
  { nome: 'Organizador B', email: 'org.b@example.com', senha: 'catraca-org-b', papel: 'organizador' },
  { nome: 'Participante Seed', email: 'participante@example.com', senha: 'catraca-participante', papel: 'participante' },
];

/** Garante as contas do PRD §3. Pode rodar quantas vezes for preciso. */
export async function semear(): Promise<void> {
  for (const conta of CONTAS) {
    await pool.query(
      `INSERT INTO usuarios (id, nome, email, senha_hash, papel)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (email) DO UPDATE
       SET nome = EXCLUDED.nome, senha_hash = EXCLUDED.senha_hash, papel = EXCLUDED.papel`,
      [novoId('usr'), conta.nome, conta.email, await gerarHash(conta.senha), conta.papel],
    );
  }
}

// `npm run seed`
if (import.meta.main) {
  await semear();
  await pool.end();
}
