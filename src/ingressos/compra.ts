import type { Tx } from '../db.js';
import { eventoVendavel } from '../eventos/repositorio.js';
import type { Evento } from '../eventos/tipos.js';
import { comEventoTravado } from '../eventos/travas.js';
import { vagasOcupadas } from '../eventos/vagas.js';
import { novoId } from '../ids.js';
import { gerarCodigo } from './codigo.js';
import { sortearResposta } from './gateway.js';
import { COLUNAS_INGRESSO } from './repositorio.js';
import type { Ingresso } from './tipos.js';

export type Comprador = { canal: 'vitrine'; usuarioId: string; email: string } | { canal: 'api'; email: string };
export type ResultadoCompra =
  | { ok: true; ingresso: Ingresso }
  | { ok: false; motivo: 'cartao_invalido' | 'evento_indisponivel' | 'sold_out' };

const TENTATIVAS_DE_CODIGO = 5;

export function cartaoValido(numero: unknown): numero is string {
  return typeof numero === 'string' && /^\d{16}$/.test(numero);
}

function codigoRepetido(erro: unknown): boolean {
  const { code, constraint } = erro as { code?: string; constraint?: string };
  return code === '23505' && constraint === 'ingressos_codigo_key';
}

/** Insere o ingresso pendente. Código repetido volta ao SAVEPOINT e tenta outro, sem perder a trava do evento. */
async function inserirIngresso(tx: Tx, evento: Evento, comprador: Comprador, cartaoFinal: string): Promise<Ingresso> {
  const compradorId = comprador.canal === 'vitrine' ? comprador.usuarioId : null;
  for (let tentativa = 1; ; tentativa++) {
    await tx.query('SAVEPOINT codigo');
    try {
      const { rows } = await tx.query<Ingresso>(
        `INSERT INTO ingressos (id, evento_id, codigo, status, canal, comprador_id, comprador_email, preco_centavos,
           cartao_final, criado_em, atualizado_em)
         VALUES ($1, $2, $3, 'pending', $4, $5, $6, $7, $8, now(), now()) RETURNING ${COLUNAS_INGRESSO}`,
        [
          novoId('tkt'),
          evento.id,
          gerarCodigo(),
          comprador.canal,
          compradorId,
          comprador.email,
          evento.precoCentavos,
          cartaoFinal,
        ],
      );
      return rows[0]!;
    } catch (erro) {
      if (!codigoRepetido(erro) || tentativa === TENTATIVAS_DE_CODIGO) throw erro;
      await tx.query('ROLLBACK TO SAVEPOINT codigo');
    }
  }
}

/**
 * Vende 1 ingresso, que nasce pendente. A resposta do gateway fica gravada na mesma transação, com a hora em
 * que vence, e quem a aplica é o worker: a compra não espera por ela.
 */
export async function comprarIngresso(
  eventoId: string,
  comprador: Comprador,
  numeroCartao: string,
): Promise<ResultadoCompra> {
  if (!cartaoValido(numeroCartao)) return { ok: false, motivo: 'cartao_invalido' };
  const { aprovado, atrasoMs } = sortearResposta(numeroCartao);
  const cartaoFinal = numeroCartao.slice(-4); // daqui em diante, só os 4 últimos dígitos

  const resultado = await comEventoTravado<ResultadoCompra>(eventoId, async (tx, evento) => {
    if (!eventoVendavel(evento)) return { ok: false, motivo: 'evento_indisponivel' };

    // Consulta separada, depois da trava: dentro do SELECT ... FOR UPDATE a contagem usaria um snapshot
    // anterior à espera e venderia além da lotação (R07).
    const ocupadas = await vagasOcupadas(tx, eventoId);
    if (evento.lotacao - ocupadas <= 0) return { ok: false, motivo: 'sold_out' };

    const ingresso = await inserirIngresso(tx, evento, comprador, cartaoFinal);
    await tx.query(
      `INSERT INTO respostas_gateway (ingresso_id, aprovado, responder_em)
       VALUES ($1, $2, now() + make_interval(secs => $3 / 1000.0))`,
      [ingresso.id, aprovado, atrasoMs],
    );
    return { ok: true, ingresso };
  });
  return resultado ?? { ok: false, motivo: 'evento_indisponivel' };
}
