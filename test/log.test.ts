import { afterEach, expect, it, vi } from 'vitest';
import { montarApp } from '../src/app.js';
import { criarUsuarioTeste } from './apoio.js';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

it('o log registra a requisição, mas nunca corpo, cookie ou senha', async () => {
  vi.stubEnv('CATRACA_LOG', 'trace');
  const saida: string[] = [];
  vi.spyOn(process.stdout, 'write').mockImplementation((texto) => {
    saida.push(String(texto));
    return true;
  });
  const { email, senha } = await criarUsuarioTeste('participante');
  const app = await montarApp();
  const headers = { cookie: 'catraca_sessao=COOKIE-MARCADO' };
  const tipoForm = 'application/x-www-form-urlencoded';
  const enviar = (tipo: string, payload: string) =>
    app.inject({ method: 'POST', url: '/entrar', headers: { ...headers, 'content-type': tipo }, payload });

  const status = [
    await enviar(tipoForm, new URLSearchParams({ email, senha }).toString()),
    await enviar(tipoForm, 'email=x@example.com&senha=SENHA-MARCADA'),
    await enviar('application/json', '{"senha":SENHA-MARCADA'),
    await enviar('text/xml', 'SENHA-MARCADA'),
  ].map((resposta) => resposta.statusCode);
  // Erro inesperado: os campos extras do erro também não podem vazar.
  app.log.error(Object.assign(new Error('falhou'), { detail: 'SENHA-MARCADA' }));
  await app.close();
  vi.restoreAllMocks();

  const log = saida.join('');
  expect(status).toEqual([303, 401, 400, 415]);
  expect(log).toContain('"method":"POST","url":"/entrar"');
  expect(log).toContain('"statusCode":401');
  expect(log).toContain('falhou');
  expect(log).not.toContain('MARCAD');
  expect(log).not.toContain(senha);
  expect(log).not.toContain(email);
});
