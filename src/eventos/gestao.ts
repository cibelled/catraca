import type { FastifyReply, FastifyRequest } from 'fastify';
import { usuarioAtual } from '../auth/guardas.js';
import type { Usuario } from '../auth/tipos.js';
import { calcularPainel, type Painel } from '../checkin/painel.js';
import { pool } from '../db.js';
import { formatarDataHora, formatarReais } from '../web/formatos.js';
import { html } from '../web/http.js';
import { esc, pagina } from '../web/layout.js';
import { buscarEventoDoOrganizador } from './repositorio.js';
import type { Evento, StatusEvento } from './tipos.js';
import { dataParaCampo, type FormEvento } from './validacao.js';

export const ROTULO_STATUS: Record<StatusEvento, string> = {
  rascunho: 'Rascunho',
  publicado: 'Publicado',
  cancelado: 'Cancelado',
};

/** Campos comuns aos formulários de criar e editar. Texto livre, para reexibir também o que é inválido. */
export function camposDoEvento(valores: FormEvento): string {
  return `<label>Nome <input name="nome" value="${esc(valores.nome)}"></label>
      <label>Data e hora de início <input name="iniciaEm" type="datetime-local" value="${esc(valores.iniciaEm)}"></label>
      <label>Local <input name="local" value="${esc(valores.local)}"></label>
      <label>Lotação <input name="lotacao" inputmode="numeric" value="${esc(valores.lotacao)}"></label>
      <label>Preço (R$) <input name="preco" inputmode="decimal" value="${esc(valores.preco)}"></label>`;
}

export function responderEventoNaoEncontrado(req: FastifyRequest, reply: FastifyReply): FastifyReply {
  const texto = 'Evento não encontrado';
  return html(reply, 404, pagina({ titulo: texto, usuario: usuarioAtual(req), corpo: '', aviso: texto }));
}

/** Evento de `:id`, se for do organizador logado. Senão responde 404 e devolve `null`. */
export async function eventoDoOrganizadorOu404(req: FastifyRequest, reply: FastifyReply): Promise<Evento | null> {
  const { id } = req.params as { id: string };
  const usuario = usuarioAtual(req);
  const evento = usuario && (await buscarEventoDoOrganizador(pool, usuario.id, id));
  if (!evento) responderEventoNaoEncontrado(req, reply);
  return evento;
}

function valoresAtuais(evento: Evento): FormEvento {
  return {
    nome: evento.nome,
    iniciaEm: dataParaCampo(evento.iniciaEm),
    local: evento.local,
    lotacao: String(evento.lotacao),
    preco: (evento.precoCentavos / 100).toFixed(2).replace('.', ','),
  };
}

function formularioEditar(evento: Evento, valores: FormEvento): string {
  if (evento.status === 'cancelado') return '';
  return `<h2>Editar</h2>
    <form id="editar" method="post" action="/organizador/eventos/${evento.id}">
      ${camposDoEvento(valores)}
      <button>Salvar</button>
    </form>`;
}

function formularioPublicar(evento: Evento): string {
  if (evento.status !== 'rascunho') return '';
  return `<form id="publicar" method="post" action="/organizador/eventos/${evento.id}/publicar"><button>Publicar</button></form>`;
}

function formularioCancelar(evento: Evento): string {
  if (evento.status !== 'publicado') return '';
  return `<form id="cancelar" method="post" action="/organizador/eventos/${evento.id}/cancelar"><button>Cancelar evento</button></form>`;
}

/** Fica também em evento cancelado, onde o código do próprio evento responde `Evento cancelado` (R10). */
function secaoCheckin(evento: Evento): string {
  return `<section id="secao-checkin"><h2>Check-in</h2>
    <form id="checkin" method="post" action="/organizador/eventos/${evento.id}/checkin">
      <label>Código do ingresso <input name="codigo" autocomplete="off"></label>
      <button>Validar</button>
    </form></section>`;
}

function secaoPainel(painel: Painel): string {
  return `<section id="painel"><h2>Painel</h2>
    <dl>
      <dt>Confirmados</dt><dd data-painel="confirmados">${painel.confirmados}</dd>
      <dt>Pendentes</dt><dd data-painel="pendentes">${painel.pendentes}</dd>
      <dt>Check-ins</dt><dd data-painel="checkins">${painel.checkins}</dd>
      <dt>Vagas disponíveis</dt><dd data-painel="vagas">${painel.vagasDisponiveis}</dd>
      <dt>Receita</dt><dd data-painel="receita">${formatarReais(painel.receitaCentavos)}</dd>
      <dt>Estornados</dt><dd data-painel="estornados">${painel.estornados}</dd>
    </dl></section>`;
}

/** `valores` preenche o formulário de edição com o que foi enviado; sem ele, vão os dados do evento. */
export async function paginaGestao(
  evento: Evento,
  usuario: Usuario,
  aviso?: string,
  valores: FormEvento = valoresAtuais(evento),
): Promise<string> {
  const painel = await calcularPainel(pool, evento);
  return pagina({
    titulo: evento.nome,
    usuario,
    aviso,
    corpo: `<p data-campo="status">Status: ${ROTULO_STATUS[evento.status]}</p>
    <p data-campo="data">Data: ${formatarDataHora(evento.iniciaEm)}</p>
    <p data-campo="local">Local: ${esc(evento.local)}</p>
    <p data-campo="lotacao">Lotação: ${evento.lotacao}</p>
    <p data-campo="preco">Preço: ${formatarReais(evento.precoCentavos)}</p>
    ${formularioEditar(evento, valores)}
    ${formularioPublicar(evento)}
    ${formularioCancelar(evento)}
    ${secaoCheckin(evento)}
    ${secaoPainel(painel)}`,
  });
}
