import { pool } from '../db.js';
import { novoId } from '../ids.js';
import { COLUNAS_EVENTO } from './repositorio.js';
import type { Evento } from './tipos.js';
import { validarEvento, type FormEvento } from './validacao.js';

export type ResultadoCriacao = { ok: true; evento: Evento } | { ok: false; status: 422; erro: string };

export async function criarEvento(organizadorId: string, form: FormEvento): Promise<ResultadoCriacao> {
  const validacao = validarEvento(form, new Date());
  if (!validacao.ok) return { ok: false, status: 422, erro: validacao.erro };

  const { nome, iniciaEm, local, lotacao, precoCentavos } = validacao.dados;
  const { rows } = await pool.query<Evento>(
    `INSERT INTO eventos (id, organizador_id, nome, inicia_em, local, lotacao, preco_centavos)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING ${COLUNAS_EVENTO}`,
    [novoId('evt'), organizadorId, nome, iniciaEm, local, lotacao, precoCentavos],
  );
  return { ok: true, evento: rows[0]! };
}
