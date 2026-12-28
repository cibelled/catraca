import { pool } from '../db.js';
import { buscarEventoDoOrganizador } from '../eventos/repositorio.js';
import { comEventoTravado } from '../eventos/travas.js';

export type ResultadoCancelamento = 'cancelado' | 'nao_encontrado' | 'rascunho' | 'ja_cancelado';

/**
 * Cancela um evento publicado e, na mesma transação, estorna os confirmados e cancela os pendentes (R11).
 *
 * Não mexe em `respostas_gateway`: o worker segue processando, e `aplicarRespostaGateway` ignora evento cancelado.
 */
export async function cancelarEvento(organizadorId: string, eventoId: string): Promise<ResultadoCancelamento> {
  if (!(await buscarEventoDoOrganizador(pool, organizadorId, eventoId))) return 'nao_encontrado';

  const resultado = await comEventoTravado<ResultadoCancelamento>(eventoId, async (tx, evento) => {
    if (evento.status === 'cancelado') return 'ja_cancelado';
    if (evento.status === 'rascunho') return 'rascunho';

    await tx.query(`UPDATE eventos SET status = 'cancelado', cancelado_em = now() WHERE id = $1`, [eventoId]);
    await tx.query(
      `UPDATE ingressos SET status = 'refunded', atualizado_em = now() WHERE evento_id = $1 AND status = 'confirmed'`,
      [eventoId],
    );
    await tx.query(
      `UPDATE ingressos SET status = 'cancelled', atualizado_em = now() WHERE evento_id = $1 AND status = 'pending'`,
      [eventoId],
    );
    return 'cancelado';
  });
  return resultado ?? 'nao_encontrado';
}
