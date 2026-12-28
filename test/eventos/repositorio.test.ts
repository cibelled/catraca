import { expect, it, vi } from 'vitest';
import type { Consultavel } from '../../src/db.js';
import { pool } from '../../src/db.js';
import {
  buscarEvento,
  buscarEventoDoOrganizador,
  eventoVendavel,
  listarEventosDoOrganizador,
  listarEventosVendaveis,
} from '../../src/eventos/repositorio.js';
import { criarEventoTeste } from '../apoio-eventos.js';
import { criarUsuarioTeste } from '../apoio.js';

it('criarEventoTeste grava, e buscarEvento devolve o mesmo evento', async () => {
  const org = await criarUsuarioTeste('organizador');
  const evento = await criarEventoTeste(org.id, { nome: 'Gravado', lotacao: 7 });
  expect(evento).toMatchObject({ nome: 'Gravado', lotacao: 7, precoCentavos: 1000, status: 'publicado' });
  expect(await buscarEvento(pool, evento.id)).toEqual(evento);
});

it('id em formato inválido devolve null sem consultar o banco', async () => {
  const query = vi.fn();
  const db = { query } as unknown as Consultavel;
  for (const id of ['x', '', 'evt_', 'evt_ABCDEFGHIJKL', 'evt_abcdefghijkl\n', '\0', `evt_${'a'.repeat(300)}`]) {
    expect(await buscarEvento(db, id)).toBeNull();
    expect(await buscarEventoDoOrganizador(db, 'usr_x', id)).toBeNull();
  }
  expect(query).not.toHaveBeenCalled();
});

it('buscarEventoDoOrganizador só devolve ao dono', async () => {
  const [a, b] = [await criarUsuarioTeste('organizador'), await criarUsuarioTeste('organizador')];
  const evento = await criarEventoTeste(a.id);
  expect(await buscarEventoDoOrganizador(pool, a.id, evento.id)).toEqual(evento);
  expect(await buscarEventoDoOrganizador(pool, b.id, evento.id)).toBeNull();
  expect(await buscarEventoDoOrganizador(pool, a.id, 'evt_naoexiste000')).toBeNull();
});

it('eventoVendavel e listarEventosVendaveis aplicam o mesmo filtro, em ordem de data', async () => {
  const org = await criarUsuarioTeste('organizador');
  const dia = (n: number) => new Date(Date.now() + n * 24 * 60 * 60 * 1000);
  const depois = await criarEventoTeste(org.id, { iniciaEm: dia(20) });
  const antes = await criarEventoTeste(org.id, { iniciaEm: dia(10) });
  const rascunho = await criarEventoTeste(org.id, { status: 'rascunho' });
  const cancelado = await criarEventoTeste(org.id, { status: 'cancelado' });

  expect([antes, depois, rascunho, cancelado].map(eventoVendavel)).toEqual([true, true, false, false]);
  const vendaveis = (await listarEventosVendaveis(pool)).filter((e) => e.organizadorId === org.id);
  expect(vendaveis).toEqual([antes, depois]);
  expect(await listarEventosDoOrganizador(pool, org.id)).toHaveLength(4);
});
