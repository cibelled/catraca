# Catraca

## Dois worktrees ao mesmo tempo

A porta e o nome do projeto Compose são configuráveis, então cada worktree tem os próprios containers, banco e gates:

```bash
CATRACA_PORTA=3101 CATRACA_PROJETO=catraca-f05 ./scripts/up.sh
CATRACA_PROJETO=catraca-f05 ./scripts/gates.sh
CATRACA_PROJETO=catraca-f05 ./scripts/down.sh
```

| Variável | Padrão | Uso |
|---|---|---|
| `CATRACA_PORTA` | `3000` | porta no host |
| `CATRACA_PROJETO` | `catraca` | nome do projeto Compose; os gates usam `<projeto>-gates` |
