import { pool } from '../db.js';
import { aplicarRespostaGateway } from './gateway.js';

function registrarErro(contexto: string, erro: unknown): void {
  // Só a mensagem: o `detail` de um erro do Postgres traz valores da linha.
  console.error(`worker do gateway: ${contexto}: ${erro instanceof Error ? erro.message : String(erro)}`);
}

/** Aplica as respostas vencidas. Nunca lança: o que falhar continua sem `processada_em` e volta no próximo ciclo. */
async function processarVencidas(): Promise<void> {
  let vencidas: { ingressoId: string }[];
  try {
    const { rows } = await pool.query<{ ingressoId: string }>(
      `SELECT ingresso_id AS "ingressoId" FROM respostas_gateway
       WHERE processada_em IS NULL AND responder_em <= now() ORDER BY responder_em LIMIT 100`,
    );
    vencidas = rows;
  } catch (erro) {
    registrarErro('falha ao buscar respostas vencidas', erro);
    return;
  }
  for (const { ingressoId } of vencidas) {
    try {
      await aplicarRespostaGateway(ingressoId);
    } catch (erro) {
      registrarErro(`falha ao aplicar a resposta do ingresso ${ingressoId}`, erro);
    }
  }
}

/**
 * Liga o worker no próprio processo. Não passe de 250 ms: o cartão rápido tem de estar confirmado em até 5 s.
 * Devolve a função que o para e espera o ciclo corrente terminar.
 */
export function iniciarWorkerGateway(intervaloMs = 200): () => Promise<void> {
  let ciclo: Promise<void> | null = null;
  const relogio = setInterval(() => {
    // Ciclo anterior ainda rodando: pula este tique.
    ciclo ??= processarVencidas().finally(() => {
      ciclo = null;
    });
  }, intervaloMs);

  return async () => {
    clearInterval(relogio);
    await ciclo;
  };
}
