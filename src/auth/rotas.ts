import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { pool } from '../db.js';
import { novoId } from '../ids.js';
import { esc, pagina } from '../web/layout.js';
import { conferirSenha, gerarHash } from './senhas.js';
import { abrirSessao, fecharSessao } from './sessao.js';
import type { Papel } from './tipos.js';

/** Campo de texto do formulário. Ausente ou repetido vira ''; o Postgres não aceita U+0000. */
function campo(req: FastifyRequest, nome: string): string {
  const valor = (req.body as Record<string, unknown> | null | undefined)?.[nome];
  return typeof valor === 'string' ? valor.replaceAll('\0', '') : '';
}

function campoEmail(req: FastifyRequest): string {
  return campo(req, 'email').trim().toLowerCase();
}

function html(reply: FastifyReply, status: number, conteudo: string): FastifyReply {
  return reply.code(status).type('text/html; charset=utf-8').send(conteudo);
}

function paginaCadastro(req: FastifyRequest, valores = { nome: '', email: '' }, aviso?: string): string {
  return pagina({
    titulo: 'Criar conta',
    usuario: req.usuario,
    aviso,
    corpo: `<form method="post" action="/cadastro">
      <label>Nome <input name="nome" autocomplete="name" value="${esc(valores.nome)}"></label>
      <label>E-mail <input name="email" type="email" autocomplete="email" value="${esc(valores.email)}"></label>
      <label>Senha <input name="senha" type="password" autocomplete="new-password"></label>
      <button>Criar conta</button>
    </form>`,
  });
}

function paginaEntrar(req: FastifyRequest, email = '', aviso?: string): string {
  return pagina({
    titulo: 'Entrar',
    usuario: req.usuario,
    aviso,
    corpo: `<form method="post" action="/entrar">
      <label>E-mail <input name="email" type="email" autocomplete="email" value="${esc(email)}"></label>
      <label>Senha <input name="senha" type="password" autocomplete="current-password"></label>
      <button>Entrar</button>
    </form>`,
  });
}

export async function rotasAuth(app: FastifyInstance): Promise<void> {
  app.get('/cadastro', async (req, reply) => html(reply, 200, paginaCadastro(req)));

  app.post('/cadastro', async (req, reply) => {
    const nome = campo(req, 'nome').trim();
    const email = campoEmail(req);
    const senha = campo(req, 'senha');
    const recusar = (aviso: string) => html(reply, 422, paginaCadastro(req, { nome, email }, aviso));

    if (!nome || !email || !senha.trim()) return recusar('Preencha nome, e-mail e senha');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return recusar('E-mail inválido');

    // O ON CONFLICT decide a duplicidade no banco, então dois cadastros simultâneos não dão 500.
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO usuarios (id, nome, email, senha_hash, papel)
       VALUES ($1, $2, $3, $4, 'participante')
       ON CONFLICT (email) DO NOTHING RETURNING id`,
      [novoId('usr'), nome, email, await gerarHash(senha)],
    );
    if (!rows[0]) return recusar('E-mail já cadastrado');

    await fecharSessao(req, reply);
    await abrirSessao(reply, rows[0].id);
    return reply.redirect('/', 303);
  });

  app.get('/entrar', async (req, reply) => html(reply, 200, paginaEntrar(req)));

  app.post('/entrar', async (req, reply) => {
    const email = campoEmail(req);
    const { rows } = await pool.query<{ id: string; papel: Papel; senha_hash: string }>(
      'SELECT id, papel, senha_hash FROM usuarios WHERE email = $1',
      [email],
    );
    const conta = rows[0];
    if (!conta || !(await conferirSenha(campo(req, 'senha'), conta.senha_hash))) {
      return html(reply, 401, paginaEntrar(req, email, 'E-mail ou senha inválidos'));
    }

    await fecharSessao(req, reply);
    await abrirSessao(reply, conta.id);
    return reply.redirect(conta.papel === 'organizador' ? '/organizador/eventos' : '/', 303);
  });

  app.post('/sair', async (req, reply) => {
    await fecharSessao(req, reply);
    return reply.redirect('/', 303);
  });
}
