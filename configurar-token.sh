#!/usr/bin/env bash
# Roda na VPS: pede o token do DuckDNS (sem mostrar na tela), guarda no .env e sobe o Caddy.
set -euo pipefail
cd "$(dirname "$0")"
read -rsp "Cole o token do DuckDNS e aperte Enter: " TOKEN; echo
[[ "$TOKEN" =~ ^[0-9a-fA-F-]{36}$ ]] || { echo "Isso nao parece um token do DuckDNS (36 caracteres). Nada foi salvo."; exit 1; }
(umask 077; printf 'DUCKDNS_TOKEN=%s\n' "$TOKEN" > .env)
docker compose up -d caddy
echo "Token salvo. O certificado sai em 1 a 2 minutos."
