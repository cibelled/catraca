import { pool } from '../db.js';
import { comEventoTravado } from '../eventos/travas.js';
import type { StatusIngresso } from './tipos.js';

export interface RespostaSorteada {
  aprovado: boolean;
  atrasoMs: number;
}

const LENTOS = ['0003', '0004'];
const APROVADOS = ['0001', '0003'];

/** Multiplicador do atraso. Só os gates definem `CATRACA_GATEWAY_ESCALA`; sem ela vale a tabela do PRD §3. */
function escalaDoAmbiente(): number {
  const escala = Number(process.env.CATRACA_GATEWAY_ESCALA);
  return escala > 0 ? escala : 1;
}

/** O que o gateway simulado vai responder para este cartão, e daqui a quanto tempo. */
export function sortearResposta(
  numeroCartao: string,
  opcoes: { escala?: number; aleatorio?: () => number } = {},
): RespostaSorteada {
  const { escala = escalaDoAmbiente(), aleatorio = Math.random } = opcoes;
  const final = numeroCartao.slice(-4);
  const atraso = LENTOS.includes(final) ? 31_000 + aleatorio() * 7_000 : 2_000 + aleatorio() * 2_000;
  return { aprovado: APROVADOS.includes(final), atrasoMs: atraso * escala };
}

/**
 * Aplica a resposta gravada na compra. Trava na ordem de sempre, evento → ingresso → resposta, e só muda
 * ingresso `pending` de evento não cancelado. Pode ser chamada de novo: a resposta vale uma vez só.
 *
 * Não olha `responder_em`: quem decide a hora é o worker.
 */
export async function aplicarRespostaGateway(ingressoId: string): Promise<'aplicada' | 'ignorada' | 'inexistente'> {
  // Sem trava, porque o evento de um ingresso não muda; a conexão volta ao pool antes da transação.
  const { rows } = await pool.query<{ eventoId: string }>(
    'SELECT evento_id AS "eventoId" FROM ingressos WHERE id = $1',
    [ingressoId],
  );
  if (!rows[0]) return 'inexistente';

  const resultado = await comEventoTravado(rows[0].eventoId, async (tx, evento) => {
    const ingresso = await tx.query<{ status: StatusIngresso }>(
      'SELECT status FROM ingressos WHERE id = $1 FOR UPDATE',
      [ingressoId],
    );
    const resposta = await tx.query<{ aprovado: boolean; processadaEm: Date | null }>(
      'SELECT aprovado, processada_em AS "processadaEm" FROM respostas_gateway WHERE ingresso_id = $1 FOR UPDATE',
      [ingressoId],
    );
    if (!resposta.rows[0] || resposta.rows[0].processadaEm) return 'ignorada';

    const muda = ingresso.rows[0]?.status === 'pending' && evento.status !== 'cancelado';
    if (muda) {
      await tx.query('UPDATE ingressos SET status = $2, atualizado_em = now() WHERE id = $1', [
        ingressoId,
        resposta.rows[0].aprovado ? 'confirmed' : 'declined',
      ]);
    }
    await tx.query('UPDATE respostas_gateway SET processada_em = now() WHERE ingresso_id = $1', [ingressoId]);
    return muda ? 'aplicada' : 'ignorada';
  });
  return resultado ?? 'inexistente';
}
