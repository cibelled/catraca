import { beforeAll, expect, it } from 'vitest';
import type { Usuario } from '../../src/auth/tipos.js';
import { fazerCheckin } from '../../src/checkin/servico.js';
import { criarEventoTeste } from '../apoio-eventos.js';
import { VINTE_RODADAS_MS } from '../apoio-ingressos.js';
import { criarUsuarioTeste } from '../apoio.js';
import { gravarIngresso } from './apoio-checkin.js';

let org: Usuario;
beforeAll(async () => {
  org = await criarUsuarioTeste('organizador');
});

it('F06-AC11 20 rodadas de 20 check-ins simultâneos do mesmo código liberam 1 entrada cada', async () => {
  const { id } = await criarEventoTeste(org.id, { lotacao: 20 });
  for (let rodada = 0; rodada < 20; rodada++) {
    const { codigo } = await gravarIngresso(id, 'confirmed');
    const mensagens = await Promise.all(Array.from({ length: 20 }, () => fazerCheckin(id, codigo)));
    expect(mensagens.filter((m) => m === 'Entrada liberada')).toHaveLength(1);
    expect(mensagens.filter((m) => m === 'Ingresso já utilizado')).toHaveLength(19);
  }
}, VINTE_RODADAS_MS);
