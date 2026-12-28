import type { FastifyInstance } from 'fastify';
import { requireParticipante, usuarioAtual } from '../auth/guardas.js';
import { pool } from '../db.js';
import { responderEventoNaoEncontrado } from '../eventos/gestao.js';
import { buscarEvento, eventoVendavel } from '../eventos/repositorio.js';
import { paginaEvento } from '../eventos/rotas-publicas.js';
import { vagasDisponiveis } from '../eventos/vagas.js';
import { campo, html } from '../web/http.js';
import { cartaoValido, comprarIngresso } from './compra.js';

export async function rotasCompra(app: FastifyInstance): Promise<void> {
  app.post('/eventos/:id/comprar', { preHandler: requireParticipante }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const evento = await buscarEvento(pool, id);
    if (!evento || !eventoVendavel(evento)) return responderEventoNaoEncontrado(req, reply);

    // A página nunca reexibe o número enviado.
    const recusarCartao = async () =>
      html(reply, 422, paginaEvento(req, evento, await vagasDisponiveis(pool, evento), 'Cartão deve ter 16 dígitos'));

    const numeroCartao = campo(req, 'numeroCartao');
    if (!cartaoValido(numeroCartao)) return recusarCartao();

    const usuario = usuarioAtual(req)!;
    const compra = await comprarIngresso(
      evento.id,
      { canal: 'vitrine', usuarioId: usuario.id, email: usuario.email },
      numeroCartao,
    );
    if (compra.ok) return reply.redirect('/meus-ingressos', 303);
    switch (compra.motivo) {
      case 'cartao_invalido':
        return recusarCartao();
      case 'evento_indisponivel':
        return responderEventoNaoEncontrado(req, reply);
      case 'sold_out':
        return html(reply, 409, paginaEvento(req, evento, 0, 'Ingressos esgotados'));
    }
  });
}
