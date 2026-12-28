import { pool } from '../db.js';
import { novoId } from '../ids.js';
import { COLUNAS_EVENTO, buscarEventoDoOrganizador } from './repositorio.js';
import type { Evento } from './tipos.js';
import { comEventoTravado } from './travas.js';
import { vagasOcupadas } from './vagas.js';
import { validarEvento, type FormEvento } from './validacao.js';

export type ResultadoCriacao = { ok: true; evento: Evento } | { ok: false; status: 422; erro: string };
export type ResultadoEdicao = { ok: true; evento: Evento } | { ok: false; status: 404 | 409 | 422; erro: string };

const NAO_ENCONTRADO = { ok: false, status: 404, erro: 'Evento não encontrado' } as const;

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

export async function atualizarEvento(
  organizadorId: string,
  eventoId: string,
  form: FormEvento,
): Promise<ResultadoEdicao> {
  if (!(await buscarEventoDoOrganizador(pool, organizadorId, eventoId))) return NAO_ENCONTRADO;

  const resultado = await comEventoTravado<ResultadoEdicao>(eventoId, async (tx, evento) => {
    if (evento.status === 'cancelado') {
      return { ok: false, status: 409, erro: 'Evento cancelado não pode ser editado' };
    }

    const validacao = validarEvento(form, new Date());
    if (!validacao.ok) return { ok: false, status: 422, erro: validacao.erro };

    const { nome, iniciaEm, local, lotacao, precoCentavos } = validacao.dados;
    if (lotacao < (await vagasOcupadas(tx, eventoId))) {
      return { ok: false, status: 422, erro: 'Lotação não pode ser menor que as vagas ocupadas' };
    }

    const { rows } = await tx.query<Evento>(
      `UPDATE eventos SET nome = $2, inicia_em = $3, local = $4, lotacao = $5, preco_centavos = $6
       WHERE id = $1 RETURNING ${COLUNAS_EVENTO}`,
      [eventoId, nome, iniciaEm, local, lotacao, precoCentavos],
    );
    return { ok: true, evento: rows[0]! };
  });
  return resultado ?? NAO_ENCONTRADO;
}

export async function publicarEvento(organizadorId: string, eventoId: string): Promise<ResultadoEdicao> {
  if (!(await buscarEventoDoOrganizador(pool, organizadorId, eventoId))) return NAO_ENCONTRADO;

  const resultado = await comEventoTravado<ResultadoEdicao>(eventoId, async (tx, evento) => {
    if (evento.status === 'cancelado') {
      return { ok: false, status: 409, erro: 'Evento cancelado não pode ser publicado' };
    }
    if (evento.status !== 'rascunho') return { ok: false, status: 409, erro: 'Evento já publicado' };
    const { rows } = await tx.query<Evento>(
      `UPDATE eventos SET status = 'publicado', publicado_em = now() WHERE id = $1 RETURNING ${COLUNAS_EVENTO}`,
      [eventoId],
    );
    return { ok: true, evento: rows[0]! };
  });
  return resultado ?? NAO_ENCONTRADO;
}
