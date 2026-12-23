import { pool } from '../src/db.js';
import type { Evento } from '../src/eventos/tipos.js';
import { novoId } from '../src/ids.js';

/** Grava um evento direto no banco. Padrão: publicado, daqui a 30 dias, lotação 5, R$ 10,00. */
export async function criarEventoTeste(
  organizadorId: string,
  dados: Partial<Omit<Evento, 'id' | 'organizadorId'>> = {},
): Promise<Evento> {
  const id = novoId('evt');
  const evento: Evento = {
    nome: `Evento ${id}`,
    iniciaEm: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    local: 'Bar do Teste',
    lotacao: 5,
    precoCentavos: 1000,
    status: 'publicado',
    ...dados,
    id,
    organizadorId,
  };
  await pool.query(
    `INSERT INTO eventos (id, organizador_id, nome, inicia_em, local, lotacao, preco_centavos, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [id, organizadorId, evento.nome, evento.iniciaEm, evento.local, evento.lotacao, evento.precoCentavos, evento.status],
  );
  return evento;
}
