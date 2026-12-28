import type { Consultavel } from '../db.js';
import type { Evento } from './tipos.js';

/** Colunas de `eventos` com os nomes de `Evento`. */
export const COLUNAS_EVENTO = `id, organizador_id AS "organizadorId", nome, inicia_em AS "iniciaEm",
  local, lotacao, preco_centavos AS "precoCentavos", status`;

export function idDeEventoValido(id: string): boolean {
  return /^evt_[a-z0-9]{12}$/.test(id);
}

export async function buscarEvento(db: Consultavel, eventoId: string): Promise<Evento | null> {
  if (!idDeEventoValido(eventoId)) return null;
  const { rows } = await db.query<Evento>(`SELECT ${COLUNAS_EVENTO} FROM eventos WHERE id = $1`, [eventoId]);
  return rows[0] ?? null;
}

/** `null` também para evento de outro organizador: quem chama não distingue alheio de inexistente. */
export async function buscarEventoDoOrganizador(
  db: Consultavel,
  organizadorId: string,
  eventoId: string,
): Promise<Evento | null> {
  const evento = await buscarEvento(db, eventoId);
  return evento?.organizadorId === organizadorId ? evento : null;
}

export function eventoVendavel(evento: Evento): boolean {
  return evento.status === 'publicado';
}

/** Mesmo filtro de `eventoVendavel`, em SQL. */
export async function listarEventosVendaveis(db: Consultavel): Promise<Evento[]> {
  const { rows } = await db.query<Evento>(
    `SELECT ${COLUNAS_EVENTO} FROM eventos WHERE status = 'publicado' ORDER BY inicia_em, id`,
  );
  return rows;
}

export async function listarEventosDoOrganizador(db: Consultavel, organizadorId: string): Promise<Evento[]> {
  const { rows } = await db.query<Evento>(
    `SELECT ${COLUNAS_EVENTO} FROM eventos WHERE organizador_id = $1 ORDER BY inicia_em, id`,
    [organizadorId],
  );
  return rows;
}
