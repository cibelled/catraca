import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { montarApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { novoId } from '../src/ids.js';
import { cookieDe, criarUsuarioTeste } from './apoio.js';

let app: FastifyInstance;
beforeAll(async () => {
  app = await montarApp();
});
afterAll(() => app.close());

const novoEmail = () => `${novoId('usr')}@example.com`;

function postar(url: string, campos: Record<string, string>, cookie = '') {
  return app.inject({
    method: 'POST',
    url,
    headers: { 'content-type': 'application/x-www-form-urlencoded', cookie },
    payload: new URLSearchParams(campos).toString(),
  });
}

async function usuarioPorEmail(email: string) {
  const { rows } = await pool.query('select nome, papel, senha_hash from usuarios where email = $1', [email]);
  return rows[0];
}

it.each([
  ['nome vazio', { nome: '  ', senha: 'segredo' }],
  ['senha vazia', { nome: 'Ana', senha: '' }],
  ['senha só com espaços', { nome: 'Ana', senha: '   ' }],
])('F01-AC08 cadastro com %s', async (_caso, campos) => {
  const email = novoEmail();
  const resposta = await postar('/cadastro', { ...campos, email });
  expect(resposta.statusCode).toBe(422);
  expect(resposta.body).toContain('<p id="aviso">Preencha nome, e-mail e senha</p>');
  expect(await usuarioPorEmail(email)).toBeUndefined();
});

it('F01-AC08 cadastro sem e-mail ou sem corpo', async () => {
  for (const resposta of [
    await postar('/cadastro', { nome: 'Ana', email: '', senha: 'segredo' }),
    await app.inject({ method: 'POST', url: '/cadastro' }),
  ]) {
    expect(resposta.statusCode).toBe(422);
    expect(resposta.body).toContain('<p id="aviso">Preencha nome, e-mail e senha</p>');
  }
});

it('F01-AC08 cadastro com e-mail inválido mantém nome e e-mail, nunca a senha', async () => {
  const resposta = await postar('/cadastro', { nome: 'Ana <b>', email: 'ana@semponto', senha: 'segredo-xyz' });
  expect(resposta.statusCode).toBe(422);
  expect(resposta.body).toContain('<p id="aviso">E-mail inválido</p>');
  expect(resposta.body).toContain('value="Ana &lt;b&gt;"');
  expect(resposta.body).toContain('value="ana@semponto"');
  expect(resposta.body).not.toContain('segredo-xyz');
});

it('F01-AC08 cadastro com e-mail repetido, inclusive em maiúsculas', async () => {
  const { email, nome } = await criarUsuarioTeste('participante');
  const resposta = await postar('/cadastro', { nome: 'Outra', email: email.toUpperCase(), senha: 'segredo' });
  expect(resposta.statusCode).toBe(422);
  expect(resposta.body).toContain('<p id="aviso">E-mail já cadastrado</p>');
  expect((await usuarioPorEmail(email)).nome).toBe(nome);
});

it('F01-AC08 cadastro simultâneo do mesmo e-mail cria uma conta só', async () => {
  const campos = { nome: 'Ana', email: novoEmail(), senha: 'segredo' };
  const respostas = await Promise.all([postar('/cadastro', campos), postar('/cadastro', campos)]);
  expect(respostas.map((r) => r.statusCode).sort()).toEqual([303, 422]);
});

it('F01-AC08 cadastro cria participante com sessão, ignora papel e aceita senha de 1 caractere', async () => {
  const email = novoEmail();
  const resposta = await postar('/cadastro', { nome: 'Ana', email, senha: 'x', papel: 'organizador' });
  expect(resposta.statusCode).toBe(303);
  expect(resposta.headers.location).toBe('/');
  expect((await usuarioPorEmail(email)).papel).toBe('participante');

  const { name, value } = resposta.cookies[0]!;
  const inicio = await app.inject({ url: '/entrar', headers: { cookie: `${name}=${value}` } });
  expect(inicio.body).toContain('Olá, Ana');
  await cookieDe(app, email, 'x');
});

it('F01-AC09 entrar e sair com cada papel', async () => {
  for (const [papel, destino] of [['organizador', '/organizador/eventos'], ['participante', '/']] as const) {
    const { email, senha, nome } = await criarUsuarioTeste(papel);
    const entrada = await postar('/entrar', { email, senha });
    expect(entrada.statusCode).toBe(303);
    expect(entrada.headers.location).toBe(destino);
    expect(entrada.headers['set-cookie']).toMatch(/^catraca_sessao=ses_[a-z0-9]{12}; Path=\/; HttpOnly; SameSite=Lax$/);

    const cookie = await cookieDe(app, email, senha);
    expect((await app.inject({ url: '/entrar', headers: { cookie } })).body).toContain(`Olá, ${nome}`);

    const saida = await postar('/sair', {}, cookie);
    expect(saida.statusCode).toBe(303);
    expect(saida.headers.location).toBe('/');
    // A sessão morre no servidor, não só no navegador.
    expect((await app.inject({ url: '/entrar', headers: { cookie } })).body).not.toContain('Olá, ');
  }
});

it('F01-AC09 entrar e sair: senha errada e e-mail inexistente dão a mesma resposta', async () => {
  const { email } = await criarUsuarioTeste('participante');
  for (const tentativa of [email, novoEmail()]) {
    const resposta = await postar('/entrar', { email: tentativa, senha: 'errada' });
    expect(resposta.statusCode).toBe(401);
    expect(resposta.body).toContain('<p id="aviso">E-mail ou senha inválidos</p>');
    expect(resposta.cookies).toEqual([]);
  }
});

it('F01-AC09 senha guardada como hash', async () => {
  const email = novoEmail();
  await postar('/cadastro', { nome: 'Ana', email, senha: 'segredo-em-claro' });
  const { senha_hash: hash } = await usuarioPorEmail(email);
  expect(hash).toMatch(/^\$2/);
  expect(hash).not.toContain('segredo-em-claro');
});
