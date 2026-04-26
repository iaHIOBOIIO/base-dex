#!/usr/bin/env bash
set -euo pipefail

if [[ -z "${PRIVATE_KEY:-}" || -z "${BASE_RPC_URL:-}" ]]; then
  echo "Set PRIVATE_KEY and BASE_RPC_URL first"
  exit 1
fi

DEPLOYER=$(cast wallet address --private-key "$PRIVATE_KEY")
mkdir -p deployments

echo "Deployer: $DEPLOYER"

FACTORY=$(forge create node_modules/@uniswap/v2-core/contracts/UniswapV2Factory.sol:UniswapV2Factory \
  --rpc-url "$BASE_RPC_URL" --private-key "$PRIVATE_KEY" --broadcast \
  --constructor-args "$DEPLOYER" | awk '/Deployed to:/ {print $3}')

WETH=$(forge create node_modules/@uniswap/v2-periphery/contracts/test/WETH9.sol:WETH9 \
  --rpc-url "$BASE_RPC_URL" --private-key "$PRIVATE_KEY" --broadcast \
  | awk '/Deployed to:/ {print $3}')

ROUTER=$(forge create node_modules/@uniswap/v2-periphery/contracts/UniswapV2Router02.sol:UniswapV2Router02 \
  --rpc-url "$BASE_RPC_URL" --private-key "$PRIVATE_KEY" --broadcast \
  --constructor-args "$FACTORY" "$WETH" | awk '/Deployed to:/ {print $3}')

TOKEN_A=$(forge create src/MockERC20.sol:MockERC20 --rpc-url "$BASE_RPC_URL" --private-key "$PRIVATE_KEY" --broadcast \
  --constructor-args "Base Dollar" "bUSD" 100000000000000000000000000 | awk '/Deployed to:/ {print $3}')

TOKEN_B=$(forge create src/MockERC20.sol:MockERC20 --rpc-url "$BASE_RPC_URL" --private-key "$PRIVATE_KEY" --broadcast \
  --constructor-args "Base Ether USD" "beUSD" 100000000000000000000000000 | awk '/Deployed to:/ {print $3}')

cast send "$TOKEN_A" "approve(address,uint256)" "$ROUTER" 0xffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff --rpc-url "$BASE_RPC_URL" --private-key "$PRIVATE_KEY" >/dev/null
cast send "$TOKEN_B" "approve(address,uint256)" "$ROUTER" 0xffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff --rpc-url "$BASE_RPC_URL" --private-key "$PRIVATE_KEY" >/dev/null

DEADLINE=$(( $(date +%s) + 1200 ))
cast send "$ROUTER" "addLiquidity(address,address,uint256,uint256,uint256,uint256,address,uint256)" \
  "$TOKEN_A" "$TOKEN_B" 50000000000000000000000 50000000000000000000000 0 0 "$DEPLOYER" "$DEADLINE" \
  --rpc-url "$BASE_RPC_URL" --private-key "$PRIVATE_KEY" >/dev/null

cat > deployments/base.json <<JSON
{
  "chainId": 8453,
  "factory": "$FACTORY",
  "router": "$ROUTER",
  "weth": "$WETH",
  "tokenA": "$TOKEN_A",
  "tokenB": "$TOKEN_B"
}
JSON

echo "Deployment saved to deployments/base.json"
cat deployments/base.json
