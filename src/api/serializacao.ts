import type { Evento } from '../eventos/tipos.js';
import type { Ingresso, StatusIngresso } from '../ingressos/tipos.js';

export interface EventoApi {
  id: string;
  name: string;
  startsAt: string;
  priceCents: number;
  availableSeats: number;
}

export interface TicketApi {
  ticketId: string;
  code: string;
  eventId: string;
  status: StatusIngresso;
  checkedIn: boolean;
}

/** Horário de São Paulo com offset fixo (sem horário de verão desde 2019), sem milissegundos. */
export function isoComOffset(data: Date): string {
  return `${new Date(data.getTime() - 3 * 60 * 60 * 1000).toISOString().slice(0, 19)}-03:00`;
}

export function eventoParaApi(evento: Evento, availableSeats: number): EventoApi {
  return {
    id: evento.id,
    name: evento.nome,
    startsAt: isoComOffset(evento.iniciaEm),
    priceCents: evento.precoCentavos,
    availableSeats,
  };
}

export function ingressoParaApi(ingresso: Ingresso): TicketApi {
  return {
    ticketId: ingresso.id,
    code: ingresso.codigo,
    eventId: ingresso.eventoId,
    status: ingresso.status,
    checkedIn: ingresso.checkInEm !== null,
  };
}
