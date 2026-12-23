import type { Usuario } from '../auth/tipos.js';

const ENTIDADES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function esc(valor: unknown): string {
  return String(valor ?? '').replace(/[&<>"']/g, (c) => ENTIDADES[c]!);
}

const ESTILO = `
  body { font-family: system-ui, sans-serif; line-height: 1.5; max-width: 48rem; margin: 0 auto; padding: 1rem; }
  header { display: flex; gap: 1rem; align-items: center; border-bottom: 1px solid #ccc; padding-bottom: .75rem; }
  header .marca { font-weight: bold; margin-right: auto; }
  header form { margin: 0; }
  label { display: block; margin: .75rem 0; }
  input { display: block; font: inherit; padding: .4rem; width: 100%; max-width: 22rem; box-sizing: border-box; }
  button { font: inherit; padding: .4rem .9rem; }
  #aviso { border-left: 4px solid #b45309; background: #fef3c7; color: #451a03; padding: .5rem .75rem; }
`;

export function pagina(opcoes: { titulo: string; usuario: Usuario | null; corpo: string; aviso?: string }): string {
  const { titulo, usuario, corpo, aviso } = opcoes;
  const conta = usuario
    ? `<span>Olá, ${esc(usuario.nome)}</span>
    <form method="post" action="/sair"><button>Sair</button></form>`
    : `<a href="/entrar">Entrar</a>
    <a href="/cadastro">Criar conta</a>`;

  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(titulo)}</title>
  <style>${ESTILO}</style>
</head>
<body>
  <header>
    <a class="marca" href="/">Catraca</a>
    ${conta}
  </header>
  <main>
    <h1>${esc(titulo)}</h1>
    ${aviso ? `<p id="aviso">${esc(aviso)}</p>` : ''}
    ${corpo}
  </main>
</body>
</html>
`;
}
