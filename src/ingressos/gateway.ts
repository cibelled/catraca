export interface RespostaSorteada {
  aprovado: boolean;
  atrasoMs: number;
}

const LENTOS = ['0003', '0004'];
const APROVADOS = ['0001', '0003'];

/** Multiplicador do atraso. Só os gates definem `CATRACA_GATEWAY_ESCALA`; sem ela vale a tabela do PRD §3. */
function escalaDoAmbiente(): number {
  const escala = Number(process.env.CATRACA_GATEWAY_ESCALA);
  return escala > 0 ? escala : 1;
}

/** O que o gateway simulado vai responder para este cartão, e daqui a quanto tempo. */
export function sortearResposta(
  numeroCartao: string,
  opcoes: { escala?: number; aleatorio?: () => number } = {},
): RespostaSorteada {
  const { escala = escalaDoAmbiente(), aleatorio = Math.random } = opcoes;
  const final = numeroCartao.slice(-4);
  const atraso = LENTOS.includes(final) ? 31_000 + aleatorio() * 7_000 : 2_000 + aleatorio() * 2_000;
  return { aprovado: APROVADOS.includes(final), atrasoMs: atraso * escala };
}
