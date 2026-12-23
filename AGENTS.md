# AGENTS.md — Catraca

Porta de entrada dos agentes. Leia antes de qualquer tarefa.

## Comandos (a criar na F01)

| Comando | O que faz |
|---|---|
| `./scripts/up.sh` | sobe produto + Postgres com a seed carregada (http://localhost:3000); preserva os dados entre subidas |
| `./scripts/down.sh` | derruba tudo que o `up.sh` iniciou; mantém o volume do banco |
| `./scripts/gates.sh` | tipos, lint e testes em banco separado; não deixa containers e nunca toca nos dados do produto |

Em worktree paralelo, use outra porta e outro projeto: `CATRACA_PORTA=3101 CATRACA_PROJETO=catraca-f05 ./scripts/up.sh` (o mesmo `CATRACA_PROJETO` em `down.sh` e `gates.sh`).

## Regras

1. Quem implementa não avalia. A avaliação roda em outra sessão ou num subagente novo, de contexto vazio, que recebe só o `contrato.md` da feature, o PRD e o produto rodando.
2. Relatório commitado nunca é alterado. Cada nova avaliação gera um arquivo novo em `docs/features/FXX/avaliacoes/`.
3. Nada vai para a `main` sem `./scripts/gates.sh` verde.
4. Uma feature só está concluída quando o relatório mais recente aprova todos os itens do contrato. Então `docs/estado.json` é atualizado com o status e o caminho desse relatório.
5. O PRD manda: spec, plano e contrato não contradizem o PRD. Se precisar mudar um critério, muda primeiro o PRD.
6. Se a implementação precisar mudar a spec ou o contrato, a mudança entra no **mesmo PR** e **antes da avaliação**. Nunca se ajusta contrato depois de um relatório para fazê-lo passar.
7. Interfaces seguem a assinatura TypeScript da spec que as provê, idêntica em quem consome. Mudar uma assinatura exige atualizar a spec que provê e as que consomem no mesmo PR.
8. Testes nos gates têm no nome o ID do critério que provam (ex.: `F03-AC07 ...`).
9. Número completo de cartão nunca é salvo nem logado.

## Mapa

- `docs/brief.md`: brief original (só leitura)
- `docs/PRD.md`: features, dependências, waves, critérios (FXX-ACnn e X-...) e funções de apoio aos contratos (§12)
- `docs/estado.json`: status de cada feature e último relatório
- `docs/features/FXX/spec.md`: decisões técnicas e interfaces
- `docs/features/FXX/plano.md`: etapas, cada uma com a prova
- `docs/features/FXX/contrato.md`: itens verificáveis e mapeamento critério → item
- `docs/features/FXX/avaliacoes/`: relatórios de avaliação (imutáveis)
