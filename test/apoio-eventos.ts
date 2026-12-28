import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import type { Papel, Usuario } from '../src/auth/tipos.js';
import { pool } from '../src/db.js';
import type { Evento } from '../src/eventos/tipos.js';
import { novoId } from '../src/ids.js';
import { cookieDe, criarUsuarioTeste } from './apoio.js';

/** Grava um evento direto no banco. Padrão: publicado, daqui a 30 dias, lotação 5, R$ 10,00. */
export async function criarEventoTeste(
  organizadorId: string,
  dados: Partial<Omit<Evento, 'id' | 'organizadorId'>> = {},
): Promise<Evento> {
  const id = novoId('evt');
  const evento: Evento = {
    nome: `Evento ${id}`,
    iniciaEm: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    local: 'Bar do Teste',
    lotacao: 5,
    precoCentavos: 1000,
    status: 'publicado',
    ...dados,
    id,
    organizadorId,
  };
  await pool.query(
    `INSERT INTO eventos (id, organizador_id, nome, inicia_em, local, lotacao, preco_centavos, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [id, organizadorId, evento.nome, evento.iniciaEm, evento.local, evento.lotacao, evento.precoCentavos, evento.status],
  );
  return evento;
}

/** Data local de São Paulo daqui a `dias`, às 20:00, no formato do campo `iniciaEm`. */
export function dataEmDias(dias: number): string {
  const data = new Date(Date.now() + dias * 24 * 60 * 60 * 1000 - 3 * 60 * 60 * 1000);
  return `${data.toISOString().slice(0, 10)}T20:00`;
}

export const FORM_VALIDO = { nome: 'Show', iniciaEm: dataEmDias(30), local: 'Bar do Teste', lotacao: '2', preco: '100,00' };

export interface Cliente {
  usuario: Usuario;
  get(url: string): Promise<LightMyRequestResponse>;
  post(url: string, campos?: Record<string, string>): Promise<LightMyRequestResponse>;
}

/** Usuário novo do papel, já logado, com atalhos para navegar e enviar formulários. */
export async function clienteNovo(app: FastifyInstance, papel: Papel): Promise<Cliente> {
  const usuario = await criarUsuarioTeste(papel);
  const cookie = await cookieDe(app, usuario.email, usuario.senha);
  return {
    usuario,
    get: (url) => app.inject({ url, headers: { cookie } }),
    post: (url, campos = {}) =>
      app.inject({
        method: 'POST',
        url,
        headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
        payload: new URLSearchParams(campos).toString(),
      }),
  };
}

/** Texto de `<p id="aviso">`, ou `null`. */
export function avisoDe(resposta: LightMyRequestResponse): string | null {
  return /<p id="aviso">([^<]*)/.exec(resposta.body)?.[1] ?? null;
}
