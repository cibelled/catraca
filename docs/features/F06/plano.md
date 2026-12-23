# Plano F06 — Check-in e painel

1. **`fazerCheckin`** com a ordem exata do R10 sob trava. Prova: testes `F06-AC01` a `F06-AC06`.
2. **Concorrência do check-in.** Prova: teste `F06-AC11`.
3. **`calcularPainel`.** Prova: testes `F06-AC07`, `F06-AC08` e `F06-AC09`.
4. **Rota e seções na página de gestão.** Prova: testes `F06-AC10`, `X-F02-F06-01` e `X-F02-F06-02`.
5. **Integração com API e cancelamento.** Prova: testes `X-F04-F06-01`, `X-F04-F06-02`, `X-F05-F06-01`, `X-F05-F06-02` e `X-F04-F05-01`.
6. **Cenários do brief.** Prova: no produto, os itens F06-C08 (passo 9) e F06-C17 (passos 12 a 14) do contrato.
7. **Fechamento.** `./scripts/gates.sh` verde e contrato inteiro no modo padrão. Depois do merge, rode o Fluxo do avaliador inteiro (passos 1 a 17) na `main`, a partir de um clone limpo, e registre a saída. Atualize o README (mapa, PRs da W4 e decisões).
