export type StatusIngresso = 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'refunded';
export type CanalVenda = 'vitrine' | 'api';

export interface Ingresso {
  id: string;
  eventoId: string;
  codigo: string;
  status: StatusIngresso;
  canal: CanalVenda;
  compradorId: string | null;
  compradorEmail: string;
  precoCentavos: number;
  checkInEm: Date | null;
}

export const ROTULO_STATUS: Record<StatusIngresso, string> = {
  pending: 'pendente',
  confirmed: 'confirmado',
  declined: 'recusado',
  cancelled: 'cancelado',
  refunded: 'estornado',
};
