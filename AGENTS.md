# AGENTS.md — Catraca

Porta de entrada dos agentes. Leia antes de qualquer tarefa.

## Comandos (a criar na F01)

| Comando | O que faz |
|---|---|
| `./scripts/up.sh` | sobe produto + Postgres com a seed carregada (http://localhost:3000) |
| `./scripts/down.sh` | derruba tudo que o `up.sh` iniciou |
| `./scripts/gates.sh` | tipos, lint e testes em banco separado; não deixa containers e nunca toca nos dados do produto |

## Regras

1. Quem implementa não avalia. A avaliação roda em outra sessão ou num subagente novo, de contexto vazio, contra o `contrato.md` da feature.
2. Relatório commitado nunca é alterado. Cada nova avaliação gera um arquivo novo em `docs/features/FXX/avaliacoes/`.
3. Nada vai para a `main` sem `./scripts/gates.sh` verde.
4. Uma feature só está concluída quando o relatório mais recente aprova todos os itens do contrato. Então `docs/estado.json` é atualizado com o status e o caminho desse relatório.
5. O PRD manda: spec, plano e contrato não contradizem o PRD. Se precisar mudar um critério, muda primeiro o PRD.
6. Número completo de cartão nunca é salvo nem logado.

## Mapa

- `docs/brief.md`: brief original (só leitura)
- `docs/PRD.md`: features, dependências, waves, critérios (FXX-ACnn e X-...)
- `docs/estado.json`: status de cada feature e último relatório
- `docs/features/FXX/spec.md`: decisões técnicas
- `docs/features/FXX/plano.md`: etapas
- `docs/features/FXX/contrato.md`: itens verificáveis e mapeamento critério → item
- `docs/features/FXX/avaliacoes/`: relatórios de avaliação (imutáveis)
