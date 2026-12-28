import type { Consultavel } from '../db.js';
import type { Evento } from './tipos.js';

/**
 * Vagas ocupadas = pendentes + confirmados (R05).
 *
 * Para decidir uma venda ou uma lotação, chame com o `tx` de `comEventoTravado`: é uma consulta separada,
 * feita depois da trava, e por isso enxerga tudo o que quem segurava a trava antes gravou.
 */
export async function vagasOcupadas(db: Consultavel, eventoId: string): Promise<number> {
  const { rows } = await db.query<{ ocupadas: number }>(
    `SELECT count(*)::int AS ocupadas FROM ingressos WHERE evento_id = $1 AND status IN ('pending', 'confirmed')`,
    [eventoId],
  );
  return rows[0]!.ocupadas;
}

/** Vagas disponíveis = lotação − ocupadas; em evento cancelado, 0 (R05). */
export async function vagasDisponiveis(db: Consultavel, evento: Evento): Promise<number> {
  if (evento.status === 'cancelado') return 0;
  return Math.max(0, evento.lotacao - (await vagasOcupadas(db, evento.id)));
}
