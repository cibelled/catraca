import { pool } from '../../src/db.js';
import { novoId } from '../../src/ids.js';
import { gerarCodigo } from '../../src/ingressos/codigo.js';
import type { CanalVenda, StatusIngresso } from '../../src/ingressos/tipos.js';

export interface IngressoGravado {
  id: string;
  codigo: string;
}

/** Grava um ingresso direto no banco. Padrão: da API, R$ 10,00, sem check-in. */
export async function gravarIngresso(
  eventoId: string,
  status: StatusIngresso,
  dados: { canal?: CanalVenda; precoCentavos?: number; checkIn?: boolean } = {},
): Promise<IngressoGravado> {
  const { canal = 'api', precoCentavos = 1000, checkIn = false } = dados;
  const ingresso = { id: novoId('tkt'), codigo: gerarCodigo() };
  await pool.query(
    `INSERT INTO ingressos (id, evento_id, codigo, status, canal, comprador_email, preco_centavos, cartao_final, check_in_em)
     VALUES ($1, $2, $3, $4, $5, 'fixture@example.com', $6, '0001', CASE WHEN $7::boolean THEN now() END)`,
    [ingresso.id, eventoId, ingresso.codigo, status, canal, precoCentavos, checkIn],
  );
  return ingresso;
}

/** A linha inteira do ingresso, para provar que nada nela mudou. */
export async function linhaDoIngresso(id: string): Promise<Record<string, unknown>> {
  const { rows } = await pool.query<Record<string, unknown>>('SELECT * FROM ingressos WHERE id = $1', [id]);
  return rows[0]!;
}

/** O painel numa linha só, como a função `painel` do PRD §12. */
export function painelDe(html: string): string {
  return [...html.matchAll(/data-painel="([a-z]*)">([^<]*)/g)].map((m) => `${m[1]}=${m[2]}`).join(' ');
}
