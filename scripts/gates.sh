#!/usr/bin/env bash
# Tipos, lint e testes contra um banco descartável, sem tocar no produto.
set -euo pipefail
cd "$(dirname "$0")/.."
P="${CATRACA_PROJETO:-catraca}"
G="${P}-gates"

trap 'docker compose -p "$G" -f compose.gates.yml down -v --remove-orphans >/dev/null 2>&1 || true' EXIT

docker compose -p "$G" -f compose.gates.yml build testes
docker compose -p "$G" -f compose.gates.yml run --rm -T -e NO_COLOR=1 testes </dev/null
