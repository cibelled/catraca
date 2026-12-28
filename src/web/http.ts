import type { FastifyReply, FastifyRequest } from 'fastify';

/** Campo de texto do formulário. Ausente ou repetido vira ''; o Postgres não aceita U+0000. */
export function campo(req: FastifyRequest, nome: string): string {
  const valor = (req.body as Record<string, unknown> | null | undefined)?.[nome];
  return typeof valor === 'string' ? valor.replaceAll('\0', '') : '';
}

export function html(reply: FastifyReply, status: number, conteudo: string): FastifyReply {
  return reply.code(status).type('text/html; charset=utf-8').send(conteudo);
}
