# Plano F03 — Compra, gateway simulado e Meus ingressos

1. **Migração `003_ingressos.sql` e tipos.** Prova: gates verdes e `\d ingressos` mostrando o `UNIQUE` em `codigo` (teste `F03-AC10`, parte do esquema).
2. **`codigo.ts`.** Prova: teste `F03-AC10` (100.000 códigos).
3. **`sortearResposta`.** Prova: teste `F03-AC04`.
4. **Corpo real de `vagasOcupadas` e `vagasDisponiveis`.** Prova: teste unitário com pending/confirmed/declined e com evento cancelado (0).
5. **`comprarIngresso`**, seguindo os passos 1 a 9 da spec. Prova: testes `F03-AC07`, `F03-AC08` (no serviço) e `F03-AC11`.
6. **`aplicarRespostaGateway` e worker**, com `try/catch` por ingresso e por ciclo. Prova: testes `F03-AC13`, `F03-AC15`, `F03-AC17` e `F03-AC17 worker continua depois de erro`.
7. **Rotas de compra e `/eventos/{id}`** com o formulário ou o esgotado, e selo na vitrine. Prova: testes `F03-AC01`, `F03-AC05`, `F03-AC06`, `F03-AC08` (HTTP), `F03-AC14` e `X-F02-F03-01`.
8. **`/meus-ingressos`**, substituindo a provisória. Prova: testes `F03-AC09` e `X-F01-F03-01`.
9. **Worker no `main.ts`.** Prova manual no produto: `comprar_vitrine` com `0001` e `esperar_status … confirmed 5` imprime `ok`.
10. **Logs e banco sem cartão.** Prova: teste `F03-AC12` e o item F03-C12 do contrato.
11. **Edição contra compras.** Prova: testes `X-F02-F03-02`, `X-F02-F03-03` e `X-F02-F03-04`.
12. **Fechamento.** Rode o contrato inteiro no modo padrão (sem `CATRACA_GATEWAY_ESCALA`), incluindo as rajadas repetidas e o reinício; atualize o README (decisões de R07 e do gateway assíncrono).
