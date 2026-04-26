export const deployment = {
  chainId: 8453,
  factory: (import.meta.env.VITE_FACTORY_ADDRESS ?? '0x0000000000000000000000000000000000000000') as `0x${string}`,
  router: (import.meta.env.VITE_ROUTER_ADDRESS ?? '0x0000000000000000000000000000000000000000') as `0x${string}`,
  tokenA: (import.meta.env.VITE_TOKEN_A ?? '0x0000000000000000000000000000000000000000') as `0x${string}`,
  tokenB: (import.meta.env.VITE_TOKEN_B ?? '0x0000000000000000000000000000000000000000') as `0x${string}`,
  pair: (import.meta.env.VITE_PAIR_ADDRESS ?? '0x0000000000000000000000000000000000000000') as `0x${string}`,
};
