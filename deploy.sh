#!/usr/bin/env bash
# Envia o back para a VPS e reinicia. Uso: ./deploy.sh usuario@ip-da-vps
# Atencao: as salas ficam em memoria; reiniciar encerra as partidas em andamento.
set -euo pipefail
cd "$(dirname "$0")"
DESTINO="${1:?uso: ./deploy.sh usuario@ip-da-vps}"

rsync -azR --delete Dockerfile .dockerignore compose.yaml configurar-token.sh package.json package-lock.json tsconfig.json \
  caddy server src/features/game "$DESTINO:cidade-dorme/"
# O Caddy so sobe depois que o token do DuckDNS existir (./configurar-token.sh na VPS).
ssh "$DESTINO" 'cd cidade-dorme && docker compose build && docker compose up -d --wait back \
  && { if [ -f .env ]; then docker compose up -d caddy; else echo "Falta rodar ./configurar-token.sh na VPS"; fi; } && docker compose ps'
