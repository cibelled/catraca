import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { pool } from '../db.js';
import { novoId } from '../ids.js';
import type { Usuario } from './tipos.js';

declare module 'fastify' {
  interface FastifyRequest {
    usuario: Usuario | null;
  }
}

const COOKIE = 'catraca_sessao';
const OPCOES = { path: '/', httpOnly: true, sameSite: 'lax' } as const;

function idDaSessao(req: FastifyRequest): string | null {
  const id = req.cookies[COOKIE];
  return id && /^ses_[a-z0-9]{12}$/.test(id) ? id : null;
}

/** Preenche `req.usuario` em toda requisição, inclusive nas que terminam em 404. */
export function instalarSessao(app: FastifyInstance): void {
  app.decorateRequest('usuario', null);
  app.addHook('onRequest', async (req) => {
    const id = idDaSessao(req);
    if (!id) return;
    const { rows } = await pool.query<Usuario>(
      `SELECT u.id, u.nome, u.email, u.papel
       FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id
       WHERE s.id = $1`,
      [id],
    );
    req.usuario = rows[0] ?? null;
  });
}

export async function abrirSessao(reply: FastifyReply, usuarioId: string): Promise<void> {
  const id = novoId('ses');
  await pool.query('INSERT INTO sessoes (id, usuario_id) VALUES ($1, $2)', [id, usuarioId]);
  reply.setCookie(COOKIE, id, OPCOES);
}

export async function fecharSessao(req: FastifyRequest, reply: FastifyReply): Promise<void> {
  const id = idDaSessao(req);
  if (id) await pool.query('DELETE FROM sessoes WHERE id = $1', [id]);
  reply.clearCookie(COOKIE, OPCOES);
}
