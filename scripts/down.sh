#!/usr/bin/env bash
# Derruba o que o up.sh subiu. Sem -v: o volume do banco é preservado.
set -euo pipefail
cd "$(dirname "$0")/.."
P="${CATRACA_PROJETO:-catraca}"

docker compose -p "$P" down --remove-orphans
