import type { Consultavel } from '../db.js';
import type { Ingresso } from './tipos.js';

/** Colunas de `ingressos` com os nomes de `Ingresso`. */
export const COLUNAS_INGRESSO = `id, evento_id AS "eventoId", codigo, status, canal, comprador_id AS "compradorId",
  comprador_email AS "compradorEmail", preco_centavos AS "precoCentavos", check_in_em AS "checkInEm"`;

export async function buscarIngresso(db: Consultavel, ingressoId: string): Promise<Ingresso | null> {
  if (!/^tkt_[a-z0-9]{12}$/.test(ingressoId)) return null;
  const { rows } = await db.query<Ingresso>(`SELECT ${COLUNAS_INGRESSO} FROM ingressos WHERE id = $1`, [ingressoId]);
  return rows[0] ?? null;
}

/** Compara o código exatamente; quem chama tira espaços e passa para maiúsculas antes. */
export async function buscarIngressoPorCodigo(db: Consultavel, codigo: string): Promise<Ingresso | null> {
  // O formato é conferido aqui porque `char(8)` ignora espaços no fim ao comparar.
  if (!/^[A-HJ-NP-Y2-9]{8}$/.test(codigo)) return null;
  const { rows } = await db.query<Ingresso>(`SELECT ${COLUNAS_INGRESSO} FROM ingressos WHERE codigo = $1`, [codigo]);
  return rows[0] ?? null;
}
