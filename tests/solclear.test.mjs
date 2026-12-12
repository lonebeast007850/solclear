import assert from 'node:assert/strict';
import test from 'node:test';
import {
  fetchSolanaMarkets,
  fetchSolanaOnchainPool,
  fetchTrendingLongTailPools,
} from '../src/core/coingecko.js';
import {
  deriveAssociatedTokenAddress,
  fetchWalletBalancesOnchain,
  inspectMintOnchain,
  isValidSolanaAddress,
} from '../src/core/solanaRpc.js';
import {
  buildShareableAppUrl,
  buildSolanaPayRequest,
  buildWalletDigest,
  computeSevenDayBacktest,
  estimateExitCashReality,
  extractMintFromUrl,
  scoreTokenClarity,
} from '../src/core/solclearEngine.js';
import { DEMO_WALLETS, SOLANA_TOKENS } from '../src/core/tokens.js';

test('scoreTokenClarity clearly separates locked tokens, regulated stablecoins, and dangerous active-authority tokens', () => {
  const jup = SOLANA_TOKENS.find((t) => t.symbol === 'JUP');
  const usdc = SOLANA_TOKENS.find((t) => t.symbol === 'USDC');

  const safeRes = scoreTokenClarity({
    tokenMeta: jup,
    market: { priceUsd: 0.2, marketCapUsd: 650_000_000, volume24hUsd: 35_000_000, change24hPct: 2.1 },
    onchain: { exists: true, mintAuthority: null, freezeAuthority: null, program: 'SPL Token' },
  });
  assert.equal(safeRes.level, 'safe');
  assert.ok(safeRes.score >= 90);

  const stableRes = scoreTokenClarity({
    tokenMeta: usdc,
    market: { priceUsd: 1.0, marketCapUsd: 40_000_000_000, volume24hUsd: 5_000_000_000, change24hPct: 0.01 },
    onchain: { exists: true, mintAuthority: 'BJE5MM...', freezeAuthority: '7dGbd2...', program: 'SPL Token' },
  });
  assert.equal(stableRes.level, 'safe', 'Regulated USDC issuer mint/freeze must not falsely penalize score');

  const rugRes = scoreTokenClarity({
    tokenMeta: { symbol: 'SCAM', name: 'Sketchy Coin' },
    market: { priceUsd: 0.001, marketCapUsd: 250_000, volume24hUsd: 4_000, change24hPct: -42 },
    onchain: { exists: true, mintAuthority: 'SomeDev111...', freezeAuthority: 'SomeDev111...', program: 'SPL Token' },
  });
  assert.equal(rugRes.level, 'danger');
  assert.ok(rugRes.score <= 25);
});

test('buildWalletDigest calculates total USD, 3-bucket risk split, and shareable plain-English digest', () => {
  const sol = SOLANA_TOKENS[0];
  const usdc = SOLANA_TOKENS[1];
  const bonk = SOLANA_TOKENS.find((t) => t.symbol === 'BONK');
  const digest = buildWalletDigest({
    owner: DEMO_WALLETS[0].address,
    balances: [
      { token: sol, amount: 10 },
      { token: usdc, amount: 500 },
      { token: bonk, amount: 10_000_000 },
    ],
    marketsByMint: {
      [sol.mint]: { priceUsd: 100, change24hPct: 5 },
      [usdc.mint]: { priceUsd: 1, change24hPct: 0 },
      [bonk.mint]: { priceUsd: 0.00005, change24hPct: -10 },
    },
    fxRates: { USD: 1, INR: 85 },
    currency: 'USD',
  });
  assert.equal(digest.totalUsd, 2000);
  assert.equal(digest.buckets.stablePct, 25);
  assert.equal(digest.buckets.corePct, 50);
  assert.equal(digest.buckets.growthPct, 25);
  assert.ok(digest.shareText.includes('Powered by CoinGecko API'));
});

test('buildSolanaPayRequest creates spec-compliant solana: URIs for native SOL and SPL tokens', () => {
  const sol = SOLANA_TOKENS[0];
  const jup = SOLANA_TOKENS.find((t) => t.symbol === 'JUP');

  const solPay = buildSolanaPayRequest({
    recipient: DEMO_WALLETS[0].address,
    amountUsd: 50,
    token: sol,
    tokenPriceUsd: 100,
    label: 'SolClear Pay',
    message: 'Dinner split',
  });
  assert.equal(solPay.tokenAmount, 0.5);
  assert.ok(solPay.uri.startsWith(`solana:${DEMO_WALLETS[0].address}?`));
  assert.ok(solPay.uri.includes('amount=0.5'));
  assert.ok(!solPay.uri.includes('spl-token='));

  const jupPay = buildSolanaPayRequest({
    recipient: DEMO_WALLETS[0].address,
    amountUsd: 20,
    token: jup,
    tokenPriceUsd: 0.2,
  });
  assert.equal(jupPay.tokenAmount, 100);
  assert.ok(jupPay.uri.includes(`spl-token=${jup.mint}`));
});

test('Solana address validation, ATA derivation, and extension URL extraction work accurately', () => {
  assert.equal(isValidSolanaAddress(DEMO_WALLETS[0].address), true);
  assert.equal(isValidSolanaAddress('not-a-solana-key'), false);

  const ata = deriveAssociatedTokenAddress(
    DEMO_WALLETS[0].address,
    'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
  );
  assert.equal(isValidSolanaAddress(ata), true);

  assert.equal(
    extractMintFromUrl('https://solscan.io/token/JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'),
    'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'
  );
  assert.equal(
    extractMintFromUrl('https://jup.ag/swap/SOL-DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'),
    'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'
  );
});

test('7-day CoinGecko sparkline backtest and shareable deep-link builder work cleanly', () => {
  const bt = computeSevenDayBacktest([100, 105, 112], 100);
  assert.equal(bt.endUsd, 112);
  assert.equal(bt.diffUsd, 12);
  assert.equal(bt.pct, 12);
  assert.equal(computeSevenDayBacktest([], 100), null);

  const link = buildShareableAppUrl('https://solclear.onrender.com/?old=1', {
    tab: 'pay',
    to: DEMO_WALLETS[0].address,
    usd: 25,
    token: 'JUP',
    note: 'Coffee',
  });
  assert.ok(link.includes('tab=pay'));
  assert.ok(link.includes('usd=25'));
  assert.ok(link.includes('token=JUP'));
  assert.ok(!link.includes('old=1'));
});

test('LIVE integration: CoinGecko API + Solana Mainnet RPC return live JUP mint & wallet balances', async () => {
  const [markets, jupOnchain, wallet] = await Promise.all([
    fetchSolanaMarkets({}),
    inspectMintOnchain('JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'),
    fetchWalletBalancesOnchain(DEMO_WALLETS[0].address),
  ]);
  assert.ok(markets.byId.solana.priceUsd > 0, 'Live SOL price from CoinGecko must be > 0');
  assert.ok(markets.byId['jupiter-exchange-solana'].sparkline7d.length > 10, 'Live 7d sparkline expected');
  assert.equal(jupOnchain.exists, true);
  assert.equal(jupOnchain.mintAuthority, null);
  assert.equal(jupOnchain.freezeAuthority, null);
  assert.ok(wallet.balances[0].amount > 0, 'Demo wallet live SOL balance must be > 0');
});

test('estimateExitCashReality and scoreTokenClarity flag illiquid pools, honeypots, and brand-new long-tail pools', () => {
  const safeExit = estimateExitCashReality(500, 1_500_000);
  assert.equal(safeExit.level, 'safe');
  assert.ok(safeExit.slippagePct < 0.5);

  const trapExit = estimateExitCashReality(500, 6_000);
  assert.equal(trapExit.level, 'danger');
  assert.ok(trapExit.slippagePct > 10);

  const honeypot = scoreTokenClarity({
    tokenMeta: { symbol: 'HONEY', name: 'Trap Token' },
    market: null,
    onchain: { exists: true, mintAuthority: null, freezeAuthority: null, program: 'SPL Token' },
    pool: {
      priceUsd: 0.004,
      fdvUsd: 180_000,
      volume24hUsd: 12_000,
      change24hPct: 45,
      topPool: {
        dex: 'pumpswap',
        reserveUsd: 8_500,
        buys24h: 120,
        sells24h: 0,
        ageHours: 6,
      },
    },
  });
  assert.equal(honeypot.level, 'danger');
  assert.ok(honeypot.checks.some((c) => c.label === 'Two-Way Sell Check' && c.status === 'fail'));
  assert.ok(honeypot.checks.some((c) => c.label === 'DEX Exit Liquidity' && c.status === 'fail'));
  assert.ok(honeypot.checks.some((c) => c.label === 'Pool Age' && c.status === 'warn'));
});

test('LIVE integration: CoinGecko Onchain (GeckoTerminal v2) returns live JUP pool liquidity & trending long-tail tokens', async () => {
  const [jupPool, trending] = await Promise.all([
    fetchSolanaOnchainPool('JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'),
    fetchTrendingLongTailPools(),
  ]);
  assert.ok(jupPool && jupPool.priceUsd > 0, 'Live GeckoTerminal JUP price must be > 0');
  assert.ok(jupPool.topPool && jupPool.topPool.reserveUsd > 100_000, 'Live JUP pool reserve must be > $100K');
  assert.ok(Array.isArray(trending) && trending.length > 0, 'Trending long-tail Solana pools must be non-empty');
});
