# Plano F02 — Eventos, vitrine e página de gestão

1. **Migração `002_eventos.sql`, tipos e repositório.** Prova: teste de que `criarEventoTeste` grava, e de que `buscarEvento(pool, 'x')` devolve `null` sem consulta.
2. **`formatos.ts`.** Prova: teste unitário em que `formatarReais(35000)` é `R$ 350,00` (com U+0020), `formatarReais(123456)` é `R$ 1.234,56` e `formatarDataHora` mostra o horário de São Paulo.
3. **`validacao.ts`** com a ordem exata. Prova: testes `F02-AC02` (parte de criação) e `F02-AC03`.
4. **Criar evento e lista do organizador.** Prova: testes `F02-AC01` e `F02-AC08`.
5. **`comEventoTravado`, `vagas.ts` provisório e edição.** Prova: teste `F02-AC06` com o mock e teste `F02-AC02` (parte de edição).
6. **Publicar sob trava.** Prova: teste `F02-AC05`.
7. **Página de gestão, `eventoDoOrganizadorOu404` e `rewriteUrl`.** Prova: testes `F02-AC07`, `F02-AC09` e `F02-AC10`.
8. **Vitrine e evento público**, substituindo a `/` provisória. Prova: testes `F02-AC04` e `F02-AC11`.
9. **Fechamento.** Rode `./scripts/gates.sh` e o contrato inteiro com o produto no ar; atualize o README (rotas do organizador) antes de pedir a avaliação.
