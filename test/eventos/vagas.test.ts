import { beforeAll, expect, it } from 'vitest';
import { pool } from '../../src/db.js';
import { vagasDisponiveis, vagasOcupadas } from '../../src/eventos/vagas.js';
import type { StatusIngresso } from '../../src/ingressos/tipos.js';
import { criarEventoTeste } from '../apoio-eventos.js';
import { criarIngressoTeste } from '../apoio-ingressos.js';
import { criarUsuarioTeste } from '../apoio.js';

let organizadorId: string;
beforeAll(async () => {
  organizadorId = (await criarUsuarioTeste('organizador')).id;
});

const TODOS: StatusIngresso[] = ['pending', 'pending', 'confirmed', 'declined', 'cancelled', 'refunded'];

it('vagas: só pendentes e confirmados do próprio evento ocupam lugar', async () => {
  const evento = await criarEventoTeste(organizadorId, { lotacao: 5 });
  const outro = await criarEventoTeste(organizadorId, { lotacao: 5 });
  expect(await vagasOcupadas(pool, evento.id)).toBe(0);
  expect(await vagasDisponiveis(pool, evento)).toBe(5);

  for (const status of TODOS) await criarIngressoTeste(evento.id, status);
  expect(await vagasOcupadas(pool, evento.id)).toBe(3);
  expect(await vagasDisponiveis(pool, evento)).toBe(2);
  expect(await vagasOcupadas(pool, outro.id)).toBe(0);
});

it('vagas: evento cancelado tem 0 disponíveis, e o resultado nunca é negativo', async () => {
  const cancelado = await criarEventoTeste(organizadorId, { lotacao: 5, status: 'cancelado' });
  expect(await vagasDisponiveis(pool, cancelado)).toBe(0);

  const cheio = await criarEventoTeste(organizadorId, { lotacao: 1 });
  for (const status of TODOS) await criarIngressoTeste(cheio.id, status);
  expect(await vagasDisponiveis(pool, cheio)).toBe(0);
});
