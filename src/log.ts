import type { FastifyRequest, FastifyServerOptions } from 'fastify';

/** Só método, URL e status: corpo, cabeçalhos e campos extras de erros nunca vão para o log. */
export function opcoesDeLog(): FastifyServerOptions['logger'] {
  return {
    level: process.env.CATRACA_LOG ?? 'info',
    stream: process.stdout,
    serializers: {
      req: (req: FastifyRequest) => ({ method: req.method, url: req.url }),
      res: (res: { statusCode?: number }) => ({ statusCode: res.statusCode }),
      // O `detail` de um erro do Postgres traz valores da linha; por isso a lista é fechada.
      err: (err: Error & { code?: string }) => ({
        type: err.name,
        code: err.code,
        message: err.message,
        stack: err.stack ?? '',
      }),
    },
  };
}
