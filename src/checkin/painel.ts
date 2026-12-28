import type { Consultavel } from '../db.js';
import type { Evento } from '../eventos/tipos.js';

export interface Painel {
  confirmados: number;
  pendentes: number;
  checkins: number;
  vagasDisponiveis: number;
  receitaCentavos: number;
  estornados: number;
}

/** Números do painel (R12), dos dois canais de venda. Uma consulta só, para que todos saiam do mesmo snapshot. */
export async function calcularPainel(db: Consultavel, evento: Evento): Promise<Painel> {
  // `count` e `sum` são bigint, que o `pg` devolve como texto.
  const { rows } = await db.query<Record<'confirmados' | 'pendentes' | 'checkins' | 'receita' | 'estornados', string>>(
    `SELECT count(*) FILTER (WHERE status = 'confirmed') AS confirmados,
            count(*) FILTER (WHERE status = 'pending') AS pendentes,
            count(*) FILTER (WHERE status = 'confirmed' AND check_in_em IS NOT NULL) AS checkins,
            coalesce(sum(preco_centavos) FILTER (WHERE status = 'confirmed'), 0) AS receita,
            count(*) FILTER (WHERE status = 'refunded') AS estornados
     FROM ingressos WHERE evento_id = $1`,
    [evento.id],
  );
  const linha = rows[0]!;
  const confirmados = Number(linha.confirmados);
  const pendentes = Number(linha.pendentes);
  return {
    confirmados,
    pendentes,
    checkins: Number(linha.checkins),
    vagasDisponiveis: evento.status === 'cancelado' ? 0 : Math.max(0, evento.lotacao - confirmados - pendentes),
    receitaCentavos: Number(linha.receita),
    estornados: Number(linha.estornados),
  };
}
