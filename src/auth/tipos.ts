export type Papel = 'organizador' | 'participante';

export interface Usuario {
  id: string;
  nome: string;
  email: string;
  papel: Papel;
}
