import type { Usuario } from '../src/auth/tipos.js';
import { pool } from '../src/db.js';
import { novoId } from '../src/ids.js';
import { gerarCodigo } from '../src/ingressos/codigo.js';
import { comprarIngresso, type Comprador } from '../src/ingressos/compra.js';
import type { StatusIngresso } from '../src/ingressos/tipos.js';

/** Limite dos testes de 20 rodadas: são centenas de transações em fila na mesma trava. */
export const VINTE_RODADAS_MS = 60_000;

/** Grava um ingresso direto no banco, sem resposta do gateway. */
export async function criarIngressoTeste(eventoId: string, status: StatusIngresso): Promise<string> {
  const id = novoId('tkt');
  await pool.query(
    `INSERT INTO ingressos (id, evento_id, codigo, status, canal, comprador_email, preco_centavos, cartao_final)
     VALUES ($1, $2, $3, $4, 'api', 'fixture@example.com', 1000, '0001')`,
    [id, eventoId, gerarCodigo(), status],
  );
  return id;
}

export async function statusDe(ingressoId: string): Promise<StatusIngresso | undefined> {
  const { rows } = await pool.query<{ status: StatusIngresso }>('SELECT status FROM ingressos WHERE id = $1', [
    ingressoId,
  ]);
  return rows[0]?.status;
}

/** Espera o ingresso chegar ao status; estoura com o status atual depois de `timeoutMs`. */
export async function esperarStatusTeste(
  ingressoId: string,
  status: StatusIngresso,
  timeoutMs: number,
): Promise<void> {
  const fim = Date.now() + timeoutMs;
  for (;;) {
    const atual = await statusDe(ingressoId);
    if (atual === status) return;
    if (Date.now() > fim) throw new Error(`${ingressoId} está ${atual} depois de ${timeoutMs} ms; esperado ${status}`);
    await new Promise((pronto) => setTimeout(pronto, 10));
  }
}

/** Compra que tem de dar certo; devolve o id do ingresso. */
export async function comprarTeste(eventoId: string, comprador: Usuario, cartao: string): Promise<string> {
  const resultado = await comprarIngresso(eventoId, compradorDe(comprador), cartao);
  if (!resultado.ok) throw new Error(`compra recusada: ${resultado.motivo}`);
  return resultado.ingresso.id;
}

export function compradorDe(usuario: Usuario): Comprador {
  return { canal: 'vitrine', usuarioId: usuario.id, email: usuario.email };
}

export async function contarIngressos(eventoId: string): Promise<number> {
  const { rows } = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM ingressos WHERE evento_id = $1', [
    eventoId,
  ]);
  return rows[0]!.n;
}
