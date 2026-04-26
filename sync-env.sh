#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_FILE="$ROOT_DIR/contracts/deployments/base.json"
ENV_FILE="$ROOT_DIR/frontend/.env"

if [[ ! -f "$DEPLOY_FILE" ]]; then
  echo "Missing $DEPLOY_FILE"
  exit 1
fi

ROUTER=$(node -e "const f=require('fs');const j=JSON.parse(f.readFileSync(process.argv[1],'utf8'));process.stdout.write(j.router);" "$DEPLOY_FILE")
TOKEN_A=$(node -e "const f=require('fs');const j=JSON.parse(f.readFileSync(process.argv[1],'utf8'));process.stdout.write(j.tokenA);" "$DEPLOY_FILE")
TOKEN_B=$(node -e "const f=require('fs');const j=JSON.parse(f.readFileSync(process.argv[1],'utf8'));process.stdout.write(j.tokenB);" "$DEPLOY_FILE")

cat > "$ENV_FILE" <<ENV
VITE_ROUTER_ADDRESS=$ROUTER
VITE_TOKEN_A=$TOKEN_A
VITE_TOKEN_B=$TOKEN_B
ENV

echo "Synced $ENV_FILE from $DEPLOY_FILE"
