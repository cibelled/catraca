# Plano F01 — Harness, seed, contas e acesso

Cada etapa termina com a prova indicada. Commit por etapa.

1. **Esqueleto Node/TS.** Crie `package.json`, `tsconfig.json`, `eslint.config.js`, `vitest.config.ts` e um teste trivial. Prova: `npm install && npx tsc --noEmit && npx eslint . && npx vitest run` passa localmente.
2. **Dockerfile, compose.yml e `up.sh` executável.** Faça o app responder só `GET /saude`. Registre o modo com `git update-index --chmod=+x scripts/up.sh` (e o mesmo para `down.sh` e `gates.sh` quando forem criados, nas etapas 3 e 4). Prova: `./scripts/up.sh` termina com exit 0, `curl -s localhost:3000/saude` imprime `{"ok":true}` e `git ls-files -s scripts/` mostra `100755`.
3. **down.sh.** Prova: depois dele, `docker ps -q --filter label=com.docker.compose.project=catraca` não imprime nada, `curl` falha com exit 7 e `docker volume ls -q | grep catraca_pgdata` ainda lista o volume.
4. **gates.sh e compose.gates.yml** (`run --rm -T testes </dev/null`, `NO_COLOR=1`). Prova: `./scripts/gates.sh` termina com exit 0 e `docker ps -aq --filter label=com.docker.compose.project=catraca-gates` não imprime nada; com um teste falhando, o exit é ≠ 0; `./scripts/gates.sh > /tmp/g.log 2>&1 &` seguido de `wait` termina com o mesmo exit, e `grep -c $'\e\[' /tmp/g.log` imprime `0`.
5. **db.ts, migrar.ts e 001_usuarios.sql.** O `globalSetup` migra o banco de teste. Prova: teste nos gates de que `select count(*) from migracoes` é ≥ 1.
6. **Seed idempotente** chamada pelo `main.ts`. Prova: teste `F01-AC02 seed idempotente`; e `./scripts/up.sh` duas vezes seguidas, as duas com exit 0.
7. **Layout, sessão, cadastro, entrar e sair.** Prova: testes `F01-AC08` e `F01-AC09` nos gates.
8. **Guardas e páginas provisórias** (`/`, `/meus-ingressos`, `/organizador/eventos`). Prova: teste `F01-AC10` e os testes de `requireParticipante`.
9. **Logger sem corpo.** Prova: teste que faz `POST /entrar` com uma senha marcada, captura o log e não encontra a senha.
10. **Porta e projeto configuráveis.** Prova: o item F01-C13 do contrato, rodado à mão (dois worktrees).
11. **README** (como rodar, pré-requisitos com Compose ≥ 2.17 e bash no WSL, Linux ou macOS, endereços, credenciais e chave de parceiro, mapa) e conferência do AGENTS.md. Prova: o item F01-C12.
12. **Fechamento.** Rode o contrato inteiro num clone limpo antes de pedir a avaliação e atualize `docs/estado.json` só depois do relatório.
