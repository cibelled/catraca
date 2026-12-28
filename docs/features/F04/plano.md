# Plano F04 — API de parceiros

Worktree próprio: `git worktree add ../catraca-f04 -b feat/f04-api main`, com `CATRACA_PORTA=3104 CATRACA_PROJETO=catraca-f04`.

1. **Plugin vazio registrado em `/api/partner`, com o hook de chave e o not-found do escopo.** Prova: teste `F04-AC02` (rotas ainda inexistentes respondem 401 sem chave e 404 `not_found` com chave).
2. **Parser cru e error handler.** Prova: teste de que `POST` com `{` e com `text/plain` não dá 400 nem 415.
3. **`GET /events`** com `isoComOffset`. Prova: teste `F04-AC01` e `X-F02-F04-01`.
4. **`POST /purchases`** na ordem da spec. Prova: testes `F04-AC03`, `AC04`, `AC05`, `AC06`, `X-F02-F04-02` e `X-F03-F04-01`.
5. **`GET /tickets/{id}`.** Prova: testes `F04-AC07`, `AC08` e `X-F03-F04-03`.
6. **Concorrência.** Prova: testes `F04-AC09` e `X-F03-F04-04`; no produto do worktree, `rajada_api` 10 vezes em eventos novos.
7. **Cartão e vínculo.** Prova: testes `F04-AC10` e `F04-AC11`.
8. **README** com exemplos de `curl` e a chave. Prova: os exemplos do README colados no terminal funcionam.
9. **Fechamento.** `./scripts/gates.sh` verde, contrato inteiro no produto do worktree, PR aberto contra a `main`. Se a F05 for mergeada antes, faça merge da main na branch, resolva `src/app.ts` e `docs/estado.json` mantendo as duas linhas, e rode os gates de novo.
