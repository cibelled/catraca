/** `R$ 1.234,56`, com espaço comum: o `Intl` usaria U+00A0, que o `grep` dos contratos não casa. */
export function formatarReais(centavos: number): string {
  const reais = String(Math.trunc(centavos / 100)).replace(/\B(?=(\d{3})+$)/g, '.');
  return `R$ ${reais},${String(centavos % 100).padStart(2, '0')}`;
}

const DATA_HORA = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** `dd/mm/aaaa HH:mm` no horário de São Paulo. */
export function formatarDataHora(data: Date): string {
  const partes = Object.fromEntries(DATA_HORA.formatToParts(data).map(({ type, value }) => [type, value]));
  return `${partes.day}/${partes.month}/${partes.year} ${partes.hour}:${partes.minute}`;
}
