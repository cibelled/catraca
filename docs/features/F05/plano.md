# Plano F05 — Cancelamento de evento

Worktree próprio: `git worktree add ../catraca-f05 -b feat/f05-cancelamento main`, com `CATRACA_PORTA=3105 CATRACA_PROJETO=catraca-f05`.

1. **`cancelarEvento`**, seguindo os passos da spec. Prova: testes `F05-AC02` e `F05-AC07` (no serviço).
2. **Rota `POST …/cancelar` e seção na página de gestão.** Prova: testes `F05-AC01`, `F05-AC07` (HTTP) e `F05-AC09`.
3. **Bloqueios de edição e publicação em evento cancelado.** Prova: teste `F05-AC04`.
4. **Compras depois do cancelamento.** Prova: teste `F05-AC05`.
5. **Respostas atrasadas.** Prova: testes `F05-AC03` e `X-F03-F05-02`.
6. **Página aberta antes das compras.** Prova: teste `F05-AC06`.
7. **Concorrência.** Prova: teste `F05-AC08`; no produto do worktree, o item F05-C08 três vezes.
8. **Fechamento.** Seção "Cancelamento" no README, `./scripts/gates.sh` verde, contrato inteiro no produto do worktree (modo padrão), PR aberto contra a `main`. Se a F04 for mergeada antes, faça merge da main na branch, resolva `src/app.ts` e `docs/estado.json` mantendo as duas linhas, e rode os gates de novo.
