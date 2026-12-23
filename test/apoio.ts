import type { FastifyInstance } from 'fastify';
import { gerarHash } from '../src/auth/senhas.js';
import type { Papel, Usuario } from '../src/auth/tipos.js';
import { pool } from '../src/db.js';
import { novoId } from '../src/ids.js';

export async function criarUsuarioTeste(papel: Papel): Promise<Usuario & { senha: string }> {
  const id = novoId('usr');
  const usuario = { id, nome: `Teste ${id}`, email: `${id}@example.com`, papel, senha: `senha-${id}` };
  await pool.query(
    'INSERT INTO usuarios (id, nome, email, senha_hash, papel) VALUES ($1, $2, $3, $4, $5)',
    [usuario.id, usuario.nome, usuario.email, await gerarHash(usuario.senha), usuario.papel],
  );
  return usuario;
}

/** Entra pela rota de verdade e devolve o valor pronto para o cabeçalho `cookie`. */
export async function cookieDe(app: FastifyInstance, email: string, senha: string): Promise<string> {
  const resposta = await app.inject({
    method: 'POST',
    url: '/entrar',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    payload: new URLSearchParams({ email, senha }).toString(),
  });
  const cookie = resposta.cookies.find(({ name }) => name === 'catraca_sessao');
  if (resposta.statusCode !== 303 || !cookie) throw new Error(`login de ${email} falhou: ${resposta.statusCode}`);
  return `${cookie.name}=${cookie.value}`;
}
