import { randomInt } from 'node:crypto';

const ALFABETO = 'abcdefghijklmnopqrstuvwxyz0123456789';

export function novoId(prefixo: 'usr' | 'evt' | 'tkt' | 'ses'): string {
  let sufixo = '';
  for (let i = 0; i < 12; i++) sufixo += ALFABETO[randomInt(ALFABETO.length)];
  return `${prefixo}_${sufixo}`;
}
