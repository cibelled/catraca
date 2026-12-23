import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { montarApp } from '../../src/app.js';
import { pool } from '../../src/db.js';
import { listarEventosDoOrganizador } from '../../src/eventos/repositorio.js';
import { formatarDataHora } from '../../src/web/formatos.js';
import { FORM_VALIDO, avisoDe, clienteNovo, criarEventoTeste, dataEmDias, type Cliente } from '../apoio-eventos.js';

let app: FastifyInstance;
let a: Cliente;
let b: Cliente;
beforeAll(async () => {
  app = await montarApp();
  a = await clienteNovo(app, 'organizador');
  b = await clienteNovo(app, 'organizador');
});
afterAll(() => app.close());

it('F02-AC01 criar evento leva à página de gestão, em rascunho', async () => {
  const resposta = await a.post('/organizador/eventos', { ...FORM_VALIDO, nome: 'Show <b>&' });
  expect(resposta.statusCode).toBe(303);
  expect(resposta.headers.location).toMatch(/^\/organizador\/eventos\/evt_[a-z0-9]{12}$/);

  const { statusCode, body } = await a.get(resposta.headers.location!);
  expect(statusCode).toBe(200);
  expect(body).toContain('<h1>Show &lt;b&gt;&amp;</h1>');
  expect(body).toContain('<p data-campo="status">Status: Rascunho</p>');
  expect(body).toContain(`<p data-campo="data">Data: ${formatarDataHora(new Date(`${FORM_VALIDO.iniciaEm}:00-03:00`))}</p>`);
  expect(body).toContain('<p data-campo="local">Local: Bar do Teste</p>');
  expect(body).toContain('<p data-campo="lotacao">Lotação: 2</p>');
  expect(body).toContain('<p data-campo="preco">Preço: R$ 100,00</p>');
});

it.each([
  ['F02-AC02 criar com a data de ontem', { iniciaEm: dataEmDias(-1) }, 'Data de início deve estar no futuro'],
  ['F02-AC03 criar com lotação 1,5', { lotacao: '1,5' }, 'Lotação deve ser um número inteiro maior ou igual a 1'],
  ['F02-AC03 criar com preço 0', { preco: '0' }, 'Preço deve ser maior que zero'],
  ['F02-AC03 criar sem local', { local: '' }, 'Preencha todos os campos'],
])('%s responde 422, reexibe os valores e não grava', async (_caso, campos, aviso) => {
  const antes = await listarEventosDoOrganizador(pool, a.usuario.id);
  const enviado = { ...FORM_VALIDO, nome: 'Reexibido "x"', ...campos };
  const resposta = await a.post('/organizador/eventos', enviado);
  expect(resposta.statusCode).toBe(422);
  expect(avisoDe(resposta)).toBe(aviso);
  expect(resposta.body).toContain('name="nome" value="Reexibido &quot;x&quot;"');
  expect(resposta.body).toContain(`value="${enviado.iniciaEm}"`);
  expect(resposta.body).toContain(`name="lotacao" inputmode="numeric" value="${enviado.lotacao}"`);
  expect(resposta.body).toContain(`name="preco" inputmode="decimal" value="${enviado.preco}"`);
  expect(await listarEventosDoOrganizador(pool, a.usuario.id)).toEqual(antes);
});

it('F02-AC08 e X-F01-F02-01 a lista mostra só os eventos do organizador logado', async () => {
  const deA = await criarEventoTeste(a.usuario.id, { status: 'rascunho' });
  const deB = await criarEventoTeste(b.usuario.id);
  const [listaA, listaB] = [await a.get('/organizador/eventos'), await b.get('/organizador/eventos')];
  expect(listaA.body).toContain(deA.nome);
  expect(listaA.body).toContain(`<a href="/organizador/eventos/${deA.id}">Gerenciar</a>`);
  expect(listaA.body).toContain('Status: Rascunho');
  expect(listaA.body).toContain('href="/organizador/eventos/novo"');
  expect(listaA.body).not.toContain(deB.nome);
  expect(listaB.body).toContain(deB.nome);
  expect(listaB.body).not.toContain(deA.nome);
});
