function decodificavel(segmento: string): boolean {
  try {
    decodeURIComponent(segmento);
    return true;
  } catch {
    return false;
  }
}

/** Troca os segmentos malformados (ex.: `%ZZ`) por um id inexistente: o roteador responderia 400 a eles. */
export function trocarSegmentosInvalidos(url: string): string {
  const fim = url.indexOf('?');
  const caminho = fim < 0 ? url : url.slice(0, fim);
  const consulta = fim < 0 ? '' : url.slice(fim);
  return caminho.split('/').map((s) => (decodificavel(s) ? s : '__invalido__')).join('/') + consulta;
}
