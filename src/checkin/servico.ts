import { comEventoTravado } from '../eventos/travas.js';
import { COLUNAS_INGRESSO } from '../ingressos/repositorio.js';
import type { Ingresso } from '../ingressos/tipos.js';

export type MensagemCheckin =
  | 'Ingresso inválido para este evento'
  | 'Evento cancelado'
  | 'Ingresso não confirmado'
  | 'Ingresso já utilizado'
  | 'Entrada liberada';

/**
 * Valida o código na porta do evento. A primeira situação verdadeira, na ordem do R10, decide a mensagem, e só
 * `Entrada liberada` grava alguma coisa.
 *
 * Presume que a posse do evento já foi conferida. Com o evento travado, check-ins simultâneos ficam em fila, e
 * o mesmo código só entra uma vez.
 */
export async function fazerCheckin(eventoId: string, codigo: string): Promise<MensagemCheckin> {
  const normalizado = codigo.trim().toUpperCase();

  const mensagem = await comEventoTravado<MensagemCheckin>(eventoId, async (tx, evento) => {
    // O formato é conferido aqui porque `char(8)` ignora espaços no fim ao comparar.
    if (!/^[A-HJ-NP-Y2-9]{8}$/.test(normalizado)) return 'Ingresso inválido para este evento';
    const { rows } = await tx.query<Ingresso>(
      `SELECT ${COLUNAS_INGRESSO} FROM ingressos WHERE codigo = $1 FOR UPDATE`,
      [normalizado],
    );
    const ingresso = rows[0];

    if (ingresso?.eventoId !== eventoId) return 'Ingresso inválido para este evento';
    if (evento.status === 'cancelado') return 'Evento cancelado';
    if (ingresso.status !== 'confirmed') return 'Ingresso não confirmado';
    if (ingresso.checkInEm !== null) return 'Ingresso já utilizado';

    // `atualizado_em` fica como está: ele mede mudança de status, e check-in não é status.
    await tx.query('UPDATE ingressos SET check_in_em = now() WHERE id = $1', [ingresso.id]);
    return 'Entrada liberada';
  });
  return mensagem ?? 'Ingresso inválido para este evento';
}
