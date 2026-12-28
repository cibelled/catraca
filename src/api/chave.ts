import { timingSafeEqual } from 'node:crypto';

export function chaveParceiro(): string {
  return process.env.CATRACA_CHAVE_PARCEIRO ?? 'chave-parceiro-dev';
}

export function chaveConfere(enviada: unknown): boolean {
  if (typeof enviada !== 'string') return false;
  const a = Buffer.from(enviada);
  const b = Buffer.from(chaveParceiro());
  // timingSafeEqual lança erro se os tamanhos diferem.
  return a.length === b.length && timingSafeEqual(a, b);
}
