# BaseV2 Pro (Uniswap V2 style)

A functional Uniswap V2-style DEX prototype on Base with:
- Foundry contracts + deployment scripts
- React/Vite dark trading UI
- MetaMask-only wallet flow

## Current deployed addresses (Base)

See `contracts/deployments/base.json`.

## Project structure

- `contracts/` Foundry workspace
- `frontend/` React + wagmi + viem UI
- `sync-env.sh` sync frontend env from deployment JSON

## 1) Contract side

```bash
cd contracts
forge build
```

Deploy (new deployment):

```bash
export BASE_RPC_URL="https://base.llamarpc.com"
export PRIVATE_KEY="<YOUR_PRIVATE_KEY>"
./script/deploy_base.sh
```

## 2) Frontend side

Sync env from latest deployment:

```bash
cd ..
./sync-env.sh
```

Install and run:

```bash
cd frontend
npm install
npm run dev
```

## 3) Manual test flow

1. Open the frontend URL from Vite
2. Connect MetaMask (Base mainnet)
3. Use Swap tab to swap bUSD -> beUSD
4. Use Liquidity tab to add liquidity

## Notes

- This is a functional prototype and not audited.
- Do not use production funds.
- Rotate any private key that has been exposed in chat/logs.
