import type { FastifyReply, FastifyRequest } from 'fastify';
import { pagina } from '../web/layout.js';
import type { Papel, Usuario } from './tipos.js';

export function usuarioAtual(req: FastifyRequest): Usuario | null {
  return req.usuario;
}

// `await` na resposta: o hook só termina com ela enviada, e o Fastify não chega à rota.
async function exigir(papel: Papel, aviso: string, req: FastifyRequest, reply: FastifyReply): Promise<void> {
  const usuario = usuarioAtual(req);
  if (!usuario) {
    await reply.redirect('/entrar', 303);
  } else if (usuario.papel !== papel) {
    await reply
      .code(403)
      .type('text/html; charset=utf-8')
      .send(pagina({ titulo: 'Acesso restrito', usuario, corpo: '', aviso }));
  }
}

export function requireOrganizador(req: FastifyRequest, reply: FastifyReply): Promise<void> {
  return exigir('organizador', 'Acesso restrito a organizadores', req, reply);
}

export function requireParticipante(req: FastifyRequest, reply: FastifyReply): Promise<void> {
  return exigir('participante', 'Acesso restrito a participantes', req, reply);
}
