import type { FastifyInstance, FastifyRequest } from 'fastify';
import { requireParticipante, usuarioAtual } from '../auth/guardas.js';
import { pool } from '../db.js';
import { responderEventoNaoEncontrado } from '../eventos/gestao.js';
import { buscarEvento, eventoVendavel } from '../eventos/repositorio.js';
import { paginaEvento } from '../eventos/rotas-publicas.js';
import { vagasDisponiveis } from '../eventos/vagas.js';
import { campo, html } from '../web/http.js';
import { esc, pagina } from '../web/layout.js';
import { cartaoValido, comprarIngresso } from './compra.js';
import { listarIngressosDoParticipante } from './repositorio.js';
import { ROTULO_STATUS, type Ingresso } from './tipos.js';

/** Numa única linha de HTML: os contratos fazem `grep` na linha do `data-ingresso`. */
function linhaDoIngresso(ingresso: Ingresso & { eventoNome: string }): string {
  const linha = `<tr data-ingresso="${ingresso.id}"><td class="evento">${esc(ingresso.eventoNome)}</td><td class="status">${ROTULO_STATUS[ingresso.status]}</td><td class="codigo">${ingresso.codigo}</td></tr>`;
  return linha.replace(/\s+/g, ' ');
}

async function paginaMeusIngressos(req: FastifyRequest): Promise<string> {
  const usuario = usuarioAtual(req)!;
  const ingressos = await listarIngressosDoParticipante(pool, usuario.id);
  return pagina({
    titulo: 'Meus ingressos',
    usuario,
    corpo: ingressos.length
      ? `<table>
    <thead><tr><th>Evento</th><th>Status</th><th>Código</th></tr></thead>
    <tbody>
${ingressos.map(linhaDoIngresso).join('\n')}
    </tbody>
    </table>`
      : '<p>Nenhum ingresso</p>',
  });
}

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

  app.get('/meus-ingressos', { preHandler: requireParticipante }, async (req, reply) =>
    html(reply, 200, await paginaMeusIngressos(req)),
  );
}
