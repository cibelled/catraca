import type { FastifyInstance, InjectOptions, LightMyRequestResponse } from 'fastify';
import { expect } from 'vitest';
import { chaveParceiro } from '../../src/api/chave.js';

export const BASE = '/api/partner';
export const EVENTO_INEXISTENTE = 'evt_naoexiste000';
export const APROVA = '4000000000000001';
export const LENTO_APROVA = '4000000000000003';
export const LENTO_RECUSA = '4000000000000004';
export const EMAIL = 'parceiro@example.com';
export const IDS_ESTRANHOS = ['123', "abc'--", '%20', '%00', '..%2F..', 'x'.repeat(300), '%ZZ'];

/** Requisição com a chave certa. Nenhum teste da API pode receber 500. */
export async function api(app: FastifyInstance, opcoes: InjectOptions): Promise<LightMyRequestResponse> {
  const resposta = await app.inject({ ...opcoes, headers: { 'x-api-key': chaveParceiro(), ...opcoes.headers } });
  expect(resposta.statusCode).toBeLessThan(500);
  return resposta;
}

export const urlDeCompra = (eventoId: string) => `${BASE}/events/${eventoId}/purchases`;

/** POST de compra com o corpo cru. */
export function enviarCompra(app: FastifyInstance, eventoId: string, payload: string, tipo = 'application/json') {
  return api(app, { method: 'POST', url: urlDeCompra(eventoId), headers: { 'content-type': tipo }, payload });
}

export function comprarApi(app: FastifyInstance, eventoId: string, cardNumber: string, buyerEmail = EMAIL) {
  return enviarCompra(app, eventoId, JSON.stringify({ buyerEmail, cardNumber }));
}

/** Status e corpo exato numa linha só, como o `curl -w` dos contratos. */
export const linha = (r: LightMyRequestResponse) => `${r.body} ${r.statusCode}`;
