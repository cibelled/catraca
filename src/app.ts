import { maxHeaderSize } from 'node:http';
import cookie from '@fastify/cookie';
import formbody from '@fastify/formbody';
import Fastify, { type FastifyInstance } from 'fastify';
import { rotasApiParceiros } from './api/parceiros.js';
import { rotasAuth } from './auth/rotas.js';
import { instalarSessao } from './auth/sessao.js';
import { rotasCancelamento } from './cancelamento/rotas.js';
import { rotasCheckin } from './checkin/rotas.js';
import { rotasEventos } from './eventos/rotas.js';
import { rotasCompra } from './ingressos/rotas.js';
import { opcoesDeLog } from './log.js';
import { rotasSaude } from './saude.js';
import { pagina } from './web/layout.js';
import { trocarSegmentosInvalidos } from './web/urls.js';

export async function montarApp(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: opcoesDeLog(),
    // Id estranho ou longo demais tem de chegar à rota e virar "não encontrado", não um erro do roteador.
    rewriteUrl: (req) => trocarSegmentosInvalidos(req.url ?? '/'),
    // Acima do limite, o roteador responde 414 antes dos hooks. O Node não aceita URL maior que `maxHeaderSize`.
    routerOptions: { maxParamLength: maxHeaderSize },
  });
  await app.register(cookie);
  await app.register(formbody);
  instalarSessao(app);

  app.setNotFoundHandler(async (req, reply) =>
    reply
      .code(404)
      .type('text/html; charset=utf-8')
      .send(pagina({ titulo: 'Erro 404', usuario: req.usuario, corpo: '', aviso: 'Página não encontrada' })),
  );

  await app.register(rotasSaude);
  await app.register(rotasAuth);
  // rotas das features (uma linha por feature, em ordem de ID)
  await app.register(rotasEventos);
  await app.register(rotasCompra);
  await app.register(rotasApiParceiros, { prefix: '/api/partner' });
  await app.register(rotasCancelamento);
  await app.register(rotasCheckin);

  return app;
}
