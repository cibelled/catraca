import { transacao, type Tx } from '../db.js';
import { COLUNAS_EVENTO, idDeEventoValido } from './repositorio.js';
import type { Evento } from './tipos.js';

const INEXISTENTE = new Error('evento inexistente');

/**
 * Transação que trava a linha do evento antes de qualquer outra. Devolve `null` se o evento não existe.
 *
 * Dentro de `fn`, use só o `tx` recebido, nunca o `pool`: quem segura a trava não pode esperar uma
 * segunda conexão, porque a fila da própria trava pode ter tomado todas.
 */
export async function comEventoTravado<T>(
  eventoId: string,
  fn: (tx: Tx, evento: Evento) => Promise<T>,
): Promise<T | null> {
  if (!idDeEventoValido(eventoId)) return null;
  try {
    return await transacao(async (tx) => {
      const { rows } = await tx.query<Evento>(`SELECT ${COLUNAS_EVENTO} FROM eventos WHERE id = $1 FOR UPDATE`, [
        eventoId,
      ]);
      if (!rows[0]) throw INEXISTENTE; // faz `transacao` dar ROLLBACK
      return await fn(tx, rows[0]);
    });
  } catch (erro) {
    if (erro === INEXISTENTE) return null;
    throw erro;
  }
}
