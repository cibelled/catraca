import { randomInt } from 'node:crypto';

// Sem Z, I, O, 0 nem 1 (PRD §3): `ZZZZZZZZ` nunca é um código gerado.
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXY23456789';

export function gerarCodigo(): string {
  let codigo = '';
  for (let i = 0; i < 8; i++) codigo += ALFABETO[randomInt(ALFABETO.length)];
  return codigo;
}
