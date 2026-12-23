#!/usr/bin/env bash
# Sobe o produto e o Postgres; só termina com o app saudável e a seed aplicada.
set -euo pipefail
cd "$(dirname "$0")/.."
P="${CATRACA_PROJETO:-catraca}"
export CATRACA_PORTA="${CATRACA_PORTA:-3000}"

docker compose -p "$P" up -d --build --wait
echo "Catraca no ar em http://localhost:$CATRACA_PORTA"
