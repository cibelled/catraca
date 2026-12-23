/** Os campos como chegam do formulário, sem conversão. */
export interface FormEvento {
  nome: string;
  iniciaEm: string;
  local: string;
  lotacao: string;
  preco: string;
}

export interface DadosEvento {
  nome: string;
  iniciaEm: Date;
  local: string;
  lotacao: number;
  precoCentavos: number;
}

export type ResultadoValidacao = { ok: true; dados: DadosEvento } | { ok: false; erro: string };

const INTEIRO_MAXIMO = 2_147_483_647; // limite do `integer` do Postgres
const FUSO_MS = 3 * 60 * 60 * 1000; // São Paulo é sempre -03:00 desde 2019

/** Data no formato do campo `iniciaEm` (`AAAA-MM-DDTHH:MM`), no horário de São Paulo. */
export function dataParaCampo(data: Date): string {
  return horarioLocal(data).slice(0, 16);
}

function horarioLocal(data: Date): string {
  return new Date(data.getTime() - FUSO_MS).toISOString().slice(0, 19);
}

function lerData(texto: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(texto)) return null;
  const completo = texto.length === 16 ? `${texto}:00` : texto;
  const data = new Date(`${completo}-03:00`);
  // A volta ao texto recusa datas que o JavaScript "corrige", como 31 de fevereiro.
  return !Number.isNaN(data.getTime()) && horarioLocal(data) === completo ? data : null;
}

function lerCentavos(texto: string): number | null {
  const partes = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(texto);
  if (!partes) return null;
  const centavos = Number(partes[1]) * 100 + Number((partes[2] ?? '').padEnd(2, '0'));
  return centavos > 0 && centavos <= INTEIRO_MAXIMO ? centavos : null;
}

/** Valida na ordem da spec; só a primeira falha volta. */
export function validarEvento(form: FormEvento, agora: Date): ResultadoValidacao {
  const nome = form.nome.trim();
  const local = form.local.trim();
  const iniciaEm = lerData(form.iniciaEm.trim());
  if (!nome || !local || !iniciaEm) return { ok: false, erro: 'Preencha todos os campos' };
  if (iniciaEm <= agora) return { ok: false, erro: 'Data de início deve estar no futuro' };

  const lotacao = /^\d+$/.test(form.lotacao) ? Number(form.lotacao) : 0;
  if (lotacao < 1 || lotacao > INTEIRO_MAXIMO) {
    return { ok: false, erro: 'Lotação deve ser um número inteiro maior ou igual a 1' };
  }

  const precoCentavos = lerCentavos(form.preco);
  if (precoCentavos === null) return { ok: false, erro: 'Preço deve ser maior que zero' };

  return { ok: true, dados: { nome, iniciaEm, local, lotacao, precoCentavos } };
}
