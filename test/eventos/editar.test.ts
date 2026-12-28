import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { montarApp } from '../../src/app.js';
import { pool } from '../../src/db.js';
import { buscarEvento } from '../../src/eventos/repositorio.js';
import { atualizarEvento } from '../../src/eventos/servico.js';
import { comEventoTravado } from '../../src/eventos/travas.js';
import { vagasOcupadas } from '../../src/eventos/vagas.js';
import { FORM_VALIDO, avisoDe, clienteNovo, criarEventoTeste, dataEmDias, type Cliente } from '../apoio-eventos.js';

vi.mock('../../src/eventos/vagas.js', () => ({ vagasOcupadas: vi.fn() }));

let app: FastifyInstance;
let org: Cliente;
beforeAll(async () => {
  app = await montarApp();
  org = await clienteNovo(app, 'organizador');
});
beforeEach(() => {
  vi.mocked(vagasOcupadas).mockReset().mockResolvedValue(2);
});
afterAll(() => app.close());

it('F02-AC06 lotação abaixo das vagas ocupadas responde 422 e não muda; igual ou acima salva', async () => {
  const { id } = await criarEventoTeste(org.usuario.id, { lotacao: 5 });
  const editar = (lotacao: string) => org.post(`/organizador/eventos/${id}`, { ...FORM_VALIDO, lotacao });

  const recusada = await editar('1');
  expect(recusada.statusCode).toBe(422);
  expect(avisoDe(recusada)).toBe('Lotação não pode ser menor que as vagas ocupadas');
  expect(recusada.body).toContain('<p data-campo="lotacao">Lotação: 5</p>');
  expect((await buscarEvento(pool, id))?.lotacao).toBe(5);

  for (const lotacao of [2, 3]) {
    const aceita = await editar(String(lotacao));
    expect(aceita.statusCode).toBe(303);
    expect(aceita.headers.location).toBe(`/organizador/eventos/${id}`);
    expect((await buscarEvento(pool, id))?.lotacao).toBe(lotacao);
  }
});

it('F02-AC06 as vagas são contadas com o evento já travado, na mesma transação', async () => {
  const { id } = await criarEventoTeste(org.usuario.id);
  let tentativa: unknown;
  vi.mocked(vagasOcupadas).mockImplementation(async (db) => {
    expect(db).not.toBe(pool);
    tentativa = await pool.query('SELECT 1 FROM eventos WHERE id = $1 FOR UPDATE NOWAIT', [id]).catch((erro) => erro);
    return 0;
  });
  expect((await atualizarEvento(org.usuario.id, id, FORM_VALIDO)).ok).toBe(true);
  expect(tentativa).toMatchObject({ code: '55P03' }); // lock_not_available
  expect(vagasOcupadas).toHaveBeenCalledWith(expect.anything(), id);
});

it('F02-AC06 o preço novo aparece na página de gestão', async () => {
  const { id } = await criarEventoTeste(org.usuario.id);
  expect((await org.post(`/organizador/eventos/${id}`, { ...FORM_VALIDO, preco: '150,00' })).statusCode).toBe(303);
  const { body } = await org.get(`/organizador/eventos/${id}`);
  expect(body).toContain('<p data-campo="preco">Preço: R$ 150,00</p>');
  expect(body).toContain('value="150,00"');
  expect(body).toContain(`value="${FORM_VALIDO.iniciaEm}"`);
});

it('F02-AC02 editar para ontem responde 422, reexibe o enviado e mantém o evento', async () => {
  const evento = await criarEventoTeste(org.usuario.id);
  const ontem = dataEmDias(-1);
  const resposta = await org.post(`/organizador/eventos/${evento.id}`, { ...FORM_VALIDO, nome: 'Outro', iniciaEm: ontem });
  expect(resposta.statusCode).toBe(422);
  expect(avisoDe(resposta)).toBe('Data de início deve estar no futuro');
  expect(resposta.body).toContain(`<h1>${evento.nome}</h1>`);
  expect(resposta.body).toContain('name="nome" value="Outro"');
  expect(resposta.body).toContain(`value="${ontem}"`);
  expect(await buscarEvento(pool, evento.id)).toEqual(evento);
});

it('duas edições simultâneas terminam sem erro', async () => {
  const { id } = await criarEventoTeste(org.usuario.id);
  const respostas = await Promise.all(
    ['3', '4'].map((lotacao) => org.post(`/organizador/eventos/${id}`, { ...FORM_VALIDO, lotacao })),
  );
  expect(respostas.map((r) => r.statusCode)).toEqual([303, 303]);
  expect([3, 4]).toContain((await buscarEvento(pool, id))?.lotacao);
});

it('comEventoTravado: a segunda operação espera e vê o resultado da primeira', async () => {
  const { id } = await criarEventoTeste(org.usuario.id, { lotacao: 5 });
  let segunda: Promise<number | null> | undefined;
  await comEventoTravado(id, async (tx) => {
    segunda = comEventoTravado(id, async (_tx, evento) => evento.lotacao);
    await new Promise((pronto) => setTimeout(pronto, 100));
    await tx.query('UPDATE eventos SET lotacao = 9 WHERE id = $1', [id]);
  });
  expect(await segunda).toBe(9);
});

it('comEventoTravado: evento inexistente devolve null sem chamar fn; erro desfaz e é relançado', async () => {
  const fn = vi.fn();
  expect(await comEventoTravado('evt_naoexiste000', fn)).toBeNull();
  expect(await comEventoTravado('x', fn)).toBeNull();
  expect(fn).not.toHaveBeenCalled();

  const { id } = await criarEventoTeste(org.usuario.id, { lotacao: 5 });
  const falha = comEventoTravado(id, async (tx) => {
    await tx.query('UPDATE eventos SET lotacao = 9 WHERE id = $1', [id]);
    throw new Error('desistir');
  });
  await expect(falha).rejects.toThrow('desistir');
  expect((await buscarEvento(pool, id))?.lotacao).toBe(5);
});

it('mais edições simultâneas do que conexões no pool não travam umas às outras', async () => {
  const { id } = await criarEventoTeste(org.usuario.id);
  const resultados = await Promise.all(
    Array.from({ length: 60 }, () => atualizarEvento(org.usuario.id, id, FORM_VALIDO)),
  );
  expect(resultados.every((r) => r.ok)).toBe(true);
});
