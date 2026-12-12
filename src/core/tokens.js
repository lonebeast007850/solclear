export const TOKEN_PROGRAM_ID_STR = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
export const TOKEN_2022_PROGRAM_ID_STR = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
export const ASSOCIATED_TOKEN_PROGRAM_ID_STR = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';

export const DEFAULT_RPC_URL = 'https://solana-rpc.publicnode.com';

// Famous public Solana mainnet wallets for 1-click zero-friction demo
export const DEMO_WALLETS = [
  {
    label: 'Anatoly (toly.sol)',
    address: '86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY',
    note: 'Solana Co-Founder public wallet',
  },
  {
    label: 'Active Solana Treasury',
    address: '5tzFkiKscXHK5ZXCGbXZxdw7gTjjD1mBwuoFbhUvuAi9',
    note: 'High-activity public Solana wallet',
  },
];

export const SOLANA_TOKENS = [
  {
    symbol: 'SOL',
    name: 'Solana',
    coingeckoId: 'solana',
    mint: 'So11111111111111111111111111111111111111112',
    isNative: true,
    decimals: 9,
    bucket: 'core',
    tagline: 'Native gas & network currency of Solana',
  },
  {
    symbol: 'USDC',
    name: 'USD Coin',
    coingeckoId: 'usd-coin',
    mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    isNative: false,
    isRegulatedStable: true,
    issuer: 'Circle',
    decimals: 6,
    bucket: 'stable',
    tagline: 'Regulated 1:1 US dollar digital cash',
  },
  {
    symbol: 'USDT',
    name: 'Tether USD',
    coingeckoId: 'tether',
    mint: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
    isNative: false,
    isRegulatedStable: true,
    issuer: 'Tether',
    decimals: 6,
    bucket: 'stable',
    tagline: 'US dollar stablecoin on Solana',
  },
  {
    symbol: 'JUP',
    name: 'Jupiter',
    coingeckoId: 'jupiter-exchange-solana',
    mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
    isNative: false,
    decimals: 6,
    bucket: 'ecosystem',
    tagline: 'Leading Solana swap aggregator token',
  },
  {
    symbol: 'BONK',
    name: 'Bonk',
    coingeckoId: 'bonk',
    mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
    isNative: false,
    decimals: 5,
    bucket: 'volatile',
    tagline: 'Community meme coin on Solana',
  },
  {
    symbol: 'PYTH',
    name: 'Pyth Network',
    coingeckoId: 'pyth-network',
    mint: 'HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3',
    isNative: false,
    decimals: 6,
    bucket: 'ecosystem',
    tagline: 'Real-time market oracle network',
  },
  {
    symbol: 'WIF',
    name: 'dogwifhat',
    coingeckoId: 'dogwifcoin',
    mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm',
    isNative: false,
    decimals: 6,
    bucket: 'volatile',
    tagline: 'High-volatility Solana meme token',
  },
  {
    symbol: 'RAY',
    name: 'Raydium',
    coingeckoId: 'raydium',
    mint: '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R',
    isNative: false,
    decimals: 6,
    bucket: 'ecosystem',
    tagline: 'Solana automated market maker & DEX',
  },
  {
    symbol: 'JTO',
    name: 'Jito',
    coingeckoId: 'jito-governance-token',
    mint: 'jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL',
    isNative: false,
    decimals: 9,
    bucket: 'ecosystem',
    tagline: 'Solana liquid staking & MEV protocol',
  },
  {
    symbol: 'RENDER',
    name: 'Render',
    coingeckoId: 'render-token',
    mint: 'rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof',
    isNative: false,
    decimals: 8,
    bucket: 'ecosystem',
    tagline: 'Decentralized GPU compute network',
  },
  {
    symbol: 'ORCA',
    name: 'Orca',
    coingeckoId: 'orca',
    mint: 'orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE',
    isNative: false,
    decimals: 6,
    bucket: 'ecosystem',
    tagline: 'Human-friendly Solana DEX',
  },
  {
    symbol: 'MSOL',
    name: 'Marinade Staked SOL',
    coingeckoId: 'msol',
    mint: 'mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So',
    isNative: false,
    decimals: 9,
    bucket: 'core',
    tagline: 'Liquid-staked SOL earning yield',
  },
  {
    symbol: 'JITOSOL',
    name: 'Jito Staked SOL',
    coingeckoId: 'jito-staked-sol',
    mint: 'J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn',
    isNative: false,
    decimals: 9,
    bucket: 'core',
    tagline: 'Liquid-staked SOL with MEV rewards',
  },
];

export function findKnownTokenByMint(mintOrSymbol) {
  const q = String(mintOrSymbol || '').trim();
  if (!q) return null;
  const upper = q.toUpperCase();
  return (
    SOLANA_TOKENS.find((t) => t.mint === q || t.symbol === upper || t.coingeckoId === q.toLowerCase()) ||
    null
  );
}
