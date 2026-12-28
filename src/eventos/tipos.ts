export type StatusEvento = 'rascunho' | 'publicado' | 'cancelado';

export interface Evento {
  id: string;
  organizadorId: string;
  nome: string;
  iniciaEm: Date;
  local: string;
  lotacao: number;
  precoCentavos: number;
  status: StatusEvento;
}
