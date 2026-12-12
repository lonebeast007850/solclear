import { isValidSolanaAddress } from './solanaRpc.js';
import { findKnownTokenByMint } from './tokens.js';

export function computeSevenDayBacktest(sparkline7d, investedUsd = 100) {
  if (!Array.isArray(sparkline7d) || sparkline7d.length < 2) return null;
  const start = Number(sparkline7d[0]);
  const end = Number(sparkline7d[sparkline7d.length - 1]);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start <= 0) return null;
  const endUsd = (investedUsd * end) / start;
  const diffUsd = endUsd - investedUsd;
  const pct = ((end - start) / start) * 100;
  return { investedUsd, endUsd, diffUsd, pct };
}

/**
 * Plain-English real exit-cash reality check using live CoinGecko Onchain DEX pool reserves.
 * Estimates constant-product AMM slippage when selling tradeUsd into the deepest pool.
 */
export function estimateExitCashReality(tradeUsd = 500, poolReserveUsd = 0) {
  const amt = Number(tradeUsd || 0);
  const reserve = Number(poolReserveUsd || 0);
  if (!Number.isFinite(amt) || amt <= 0 || !Number.isFinite(reserve) || reserve <= 0) {
    return null;
  }
  const halfDepth = reserve / 2;
  const impactRatio = amt / (halfDepth + amt);
  const slippagePct = Math.min(99.5, impactRatio * 100);
  const estimatedOutUsd = Math.max(0, amt * (1 - slippagePct / 100));
  const lossUsd = Math.max(0, amt - estimatedOutUsd);
  const level = slippagePct < 1.5 ? 'safe' : slippagePct < 6 ? 'caution' : 'danger';
  const summary =
    level === 'safe'
      ? `Safe exit: selling $${amt.toLocaleString('en-US')} into the top pool moves price by ~${slippagePct.toFixed(2)}% (~$${estimatedOutUsd.toFixed(2)} cash out).`
      : level === 'caution'
        ? `Noticeable slippage: selling $${amt.toLocaleString('en-US')} loses ~${slippagePct.toFixed(1)}% (~$${lossUsd.toFixed(2)}) in thin pool depth.`
        : `Illiquid exit trap: selling $${amt.toLocaleString('en-US')} would lose ~${slippagePct.toFixed(1)}% (~$${lossUsd.toFixed(0)}) because the pool only holds ${formatCompactUsd(reserve)}!`;
  return { tradeUsd: amt, poolReserveUsd: reserve, estimatedOutUsd, lossUsd, slippagePct, level, summary };
}

export function buildShareableAppUrl(baseUrl, params) {
  const u = new URL(baseUrl);
  u.search = '';
  for (const [k, v] of Object.entries(params || {})) {
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      u.searchParams.set(k, String(v).trim());
    }
  }
  return u.toString();
}

export function formatMoney(amountUsd, currency = 'USD', fxRates = { USD: 1, INR: 85, EUR: 0.92, GBP: 0.79 }) {
  const rate = fxRates[currency] || 1;
  const val = Number(amountUsd || 0) * rate;
  const sym = currency === 'INR' ? '₹' : currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : '$';
  if (val === 0) return `${sym}0.00`;
  if (Math.abs(val) < 0.01) return `${sym}${val.toFixed(6)}`;
  if (Math.abs(val) < 1) return `${sym}${val.toFixed(4)}`;
  return `${sym}${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatCompactUsd(val) {
  const n = Number(val || 0);
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return `$${n.toFixed(0)}`;
}

/**
 * Turns live Solana onchain authority flags + CoinGecko market metrics + CoinGecko Onchain
 * (GeckoTerminal) DEX pool liquidity into a plain-English 0-100 Clarity Score.
 */
export function scoreTokenClarity({ tokenMeta, market, onchain, pool = null }) {
  let score = 100;
  const bullets = [];
  const checks = [];

  if (!onchain || !onchain.exists) {
    return {
      score: 10,
      level: 'danger',
      badge: 'Not Found Onchain',
      headline: 'This address does not look like an active Solana token.',
      bullets: [
        'No live SPL mint account was found at this address on Solana Mainnet.',
        'Double-check the address before sending money or swapping.',
      ],
      checks: [
        { label: 'Onchain Mint Account', status: 'fail', detail: 'Not found on Solana Mainnet' },
      ],
    };
  }

  const isRegulatedStable = Boolean(tokenMeta?.isRegulatedStable);
  const isNative = Boolean(onchain.isNativeSol);
  const topPool = pool?.topPool || null;
  const effectivePrice = market?.priceUsd || pool?.priceUsd || 0;
  const effectiveMcap = market?.marketCapUsd || pool?.marketCapUsd || pool?.fdvUsd || 0;
  const effectiveVol = market?.volume24hUsd || pool?.volume24hUsd || topPool?.volume24hUsd || 0;
  const effectiveChange24h =
    typeof market?.change24hPct === 'number' ? market.change24hPct : pool?.change24hPct || 0;

  // 1. Mint Authority Check (Can someone print unlimited new tokens?)
  if (isNative) {
    checks.push({ label: 'Token Supply Control', status: 'pass', detail: 'Native Solana protocol asset' });
    bullets.push('SOL is Solana’s native network currency — no individual creator can secretly rug or freeze it.');
  } else if (!onchain.mintAuthority) {
    checks.push({ label: 'Mint Authority', status: 'pass', detail: 'Revoked (Supply Locked)' });
    bullets.push('Supply is permanently locked on Solana — nobody can secretly mint extra tokens to dilute your balance.');
  } else if (isRegulatedStable) {
    checks.push({
      label: 'Mint Authority',
      status: 'info',
      detail: `Managed by ${tokenMeta.issuer} (normal for fiat-backed stablecoins)`,
    });
    bullets.push(
      `Issued by ${tokenMeta.issuer}: minting is controlled so 1 ${tokenMeta.symbol} stays backed by real US dollars.`
    );
  } else {
    score -= 32;
    checks.push({ label: 'Mint Authority', status: 'fail', detail: 'ACTIVE — Creator can mint unlimited supply' });
    bullets.push('Warning: the token creator still controls Mint Authority and can print unlimited new tokens at any time.');
  }

  // 2. Freeze Authority Check (Can someone block you from selling?)
  if (isNative) {
    checks.push({ label: 'Wallet Freeze Risk', status: 'pass', detail: 'Cannot be frozen' });
  } else if (!onchain.freezeAuthority) {
    checks.push({ label: 'Freeze Authority', status: 'pass', detail: 'Revoked (Cannot Freeze Wallets)' });
    bullets.push('Freeze Authority is revoked — nobody can lock your wallet or stop you from selling later.');
  } else if (isRegulatedStable) {
    checks.push({
      label: 'Freeze Authority',
      status: 'info',
      detail: `Compliance control by ${tokenMeta.issuer}`,
    });
  } else {
    score -= 28;
    checks.push({ label: 'Freeze Authority', status: 'fail', detail: 'ACTIVE — Creator can freeze holder wallets' });
    bullets.push('Danger: Freeze Authority is active — the creator can block holders from selling or transferring.');
  }

  // 3. CoinGecko Market Cap & Liquidity Check (works for BOTH core CoinGecko v3 & Long-Tail GeckoTerminal!)
  if (!effectivePrice) {
    score -= 30;
    checks.push({ label: 'CoinGecko Market Listing', status: 'warn', detail: 'Not actively priced on CoinGecko' });
    bullets.push('Not tracked with active market data on CoinGecko — likely brand-new, very illiquid, or unverified.');
  } else {
    const mcap = effectiveMcap;
    const vol = effectiveVol;
    const abs24h = Math.abs(effectiveChange24h);
    const sourceLabel = market?.priceUsd ? 'CoinGecko' : 'CoinGecko Onchain';

    if (mcap >= 100_000_000) {
      checks.push({ label: `Market Size (${sourceLabel})`, status: 'pass', detail: `${formatCompactUsd(mcap)} market cap` });
    } else if (mcap >= 10_000_000) {
      score -= 8;
      checks.push({ label: `Market Size (${sourceLabel})`, status: 'warn', detail: `${formatCompactUsd(mcap)} mid-cap` });
      bullets.push(`Mid-size market cap (${formatCompactUsd(mcap)}) — prices can swing noticeably on large orders.`);
    } else if (mcap > 0) {
      score -= 18;
      checks.push({ label: `Market Size (${sourceLabel})`, status: 'warn', detail: `${formatCompactUsd(mcap)} small-cap / long-tail` });
      bullets.push(`Small-cap long-tail token (${formatCompactUsd(mcap)}) — expect steep volatility.`);
    } else {
      score -= 12;
      checks.push({ label: `Market Size (${sourceLabel})`, status: 'warn', detail: 'Unverified market cap' });
    }

    if (vol >= 1_000_000) {
      checks.push({ label: '24h Trading Activity', status: 'pass', detail: `${formatCompactUsd(vol)} daily volume` });
      bullets.push(`Healthy daily trading activity (${formatCompactUsd(vol)} in 24h), so small everyday trades exit easily.`);
    } else if (vol >= 50_000) {
      score -= 6;
      checks.push({ label: '24h Trading Activity', status: 'warn', detail: `${formatCompactUsd(vol)} moderate volume` });
    } else {
      score -= 16;
      checks.push({ label: '24h Trading Activity', status: 'fail', detail: `${formatCompactUsd(vol)} very thin liquidity` });
      bullets.push('Very low 24h trading volume — you may get heavy price slippage when trying to sell.');
    }

    if (abs24h >= 12) {
      score -= 10;
      bullets.push(`Moving fast today (${effectiveChange24h >= 0 ? '+' : ''}${effectiveChange24h.toFixed(1)}% in 24h) — treat as high-volatility.`);
    } else if (typeof market?.athChangePct === 'number' && market.athChangePct <= -75 && !isRegulatedStable) {
      score -= 5;
      bullets.push(`Currently ${Math.abs(market.athChangePct).toFixed(0)}% below its all-time high — only spend what you can comfortably hold.`);
    }
  }

  // 4. Live DEX Pool Liquidity, Pool Age & Honeypot Buy/Sell Check (CoinGecko Onchain / GeckoTerminal)
  if (topPool) {
    const reserve = topPool.reserveUsd || 0;
    const dexLabel = topPool.dex ? ` on ${topPool.dex}` : '';
    if (reserve >= 250_000) {
      checks.push({
        label: 'DEX Exit Liquidity',
        status: 'pass',
        detail: `${formatCompactUsd(reserve)} in top pool${dexLabel}`,
      });
    } else if (reserve >= 25_000) {
      score -= 8;
      checks.push({
        label: 'DEX Exit Liquidity',
        status: 'warn',
        detail: `${formatCompactUsd(reserve)} thin pool${dexLabel}`,
      });
      bullets.push(`Top DEX pool holds ${formatCompactUsd(reserve)} — keep order sizes small to avoid heavy exit slippage.`);
    } else {
      score -= 22;
      checks.push({
        label: 'DEX Exit Liquidity',
        status: 'fail',
        detail: `${formatCompactUsd(reserve)} illiquid pool — high exit risk`,
      });
      bullets.push(`Danger: top DEX pool only holds ${formatCompactUsd(reserve)} — cashing out could crash your exit price.`);
    }

    const buys = topPool.buys24h || 0;
    const sells = topPool.sells24h || 0;
    if (buys >= 20 && (sells === 0 || sells / buys < 0.05)) {
      score -= 25;
      checks.push({
        label: 'Two-Way Sell Check',
        status: 'fail',
        detail: `${buys} buys vs ${sells} sells (24h) — possible sell trap`,
      });
      bullets.push(`Honeypot warning: ${buys} buys but only ${sells} sells in 24h — holders may be unable to sell.`);
    } else if (buys + sells > 0) {
      checks.push({
        label: 'Two-Way Sell Check',
        status: 'pass',
        detail: `${buys.toLocaleString('en-US')} buys · ${sells.toLocaleString('en-US')} sells (24h)`,
      });
    }

    if (typeof topPool.ageHours === 'number' && topPool.ageHours < 48 && !isNative && !isRegulatedStable) {
      score -= 10;
      const ageTxt = topPool.ageHours < 1 ? '<1h old' : `${Math.round(topPool.ageHours)}h old`;
      checks.push({
        label: 'Pool Age',
        status: 'warn',
        detail: `Brand-new pool (${ageTxt})`,
      });
      bullets.push(`Brand-new DEX pool (${ageTxt}) — most rug pulls happen in the first 48 hours.`);
    }
  }

  score = Math.max(5, Math.min(100, Math.round(score)));
  const level = score >= 80 ? 'safe' : score >= 55 ? 'caution' : 'danger';
  const badge =
    level === 'safe' ? 'Clear & Established' : level === 'caution' ? 'Use Caution' : 'High Risk — Pause';
  const headline =
    level === 'safe'
      ? 'Clean onchain controls and healthy CoinGecko liquidity.'
      : level === 'caution'
        ? 'Live token, but expect noticeable price swings or smaller pool liquidity.'
        : 'Red flags detected in onchain permissions or DEX exit liquidity.';

  return { score, level, badge, headline, bullets: bullets.slice(0, 5), checks };
}

/**
 * Builds a plain-English consumer Wallet Health Digest from live Solana RPC balances + CoinGecko prices.
 */
export function buildWalletDigest({ owner, balances, marketsByMint, fxRates, currency = 'USD' }) {
  const holdings = balances
    .map((b) => {
      const m = marketsByMint[b.token.mint] || null;
      const priceUsd = m?.priceUsd || (b.token.isRegulatedStable ? 1 : 0);
      const valueUsd = b.amount * priceUsd;
      const change24hPct = m?.change24hPct ?? 0;
      return {
        symbol: b.token.symbol,
        name: b.token.name,
        mint: b.token.mint,
        bucket: b.token.bucket,
        amount: b.amount,
        priceUsd,
        valueUsd,
        change24hPct,
        image: m?.image || '',
      };
    })
    .filter((h) => h.symbol === 'SOL' || h.valueUsd >= 0.01)
    .sort((a, b) => b.valueUsd - a.valueUsd);

  const totalUsd = holdings.reduce((s, h) => s + h.valueUsd, 0);
  const bucketTotals = { stable: 0, core: 0, ecosystem: 0, volatile: 0 };
  for (const h of holdings) {
    bucketTotals[h.bucket] = (bucketTotals[h.bucket] || 0) + h.valueUsd;
  }

  const pct = (v) => (totalUsd > 0 ? Math.round((v / totalUsd) * 100) : 0);
  const fmtPct = (v, p) => (v > 0 && p === 0 ? '<1%' : `${p}%`);
  const stablePct = pct(bucketTotals.stable);
  const corePct = pct(bucketTotals.core);
  const growthUsd = bucketTotals.ecosystem + bucketTotals.volatile;
  const growthPct = Math.max(0, 100 - stablePct - corePct);
  const stableLabel = fmtPct(bucketTotals.stable, stablePct);
  const coreLabel = fmtPct(bucketTotals.core, corePct);
  const growthLabel = fmtPct(growthUsd, growthPct);

  // Weighted 24h portfolio change
  const weighted24hPct =
    totalUsd > 0
      ? holdings.reduce((s, h) => s + (h.valueUsd / totalUsd) * (h.change24hPct || 0), 0)
      : 0;

  let summaryTip = '';
  if (totalUsd === 0) {
    summaryTip = 'This wallet currently holds 0 tracked balance across SOL and major SPL tokens.';
  } else if (stablePct >= 70) {
    summaryTip = `Super steady: ${stablePct}% of your balance sits in US-dollar stablecoins, keeping your daily swings minimal.`;
  } else if (growthPct >= 50) {
    summaryTip = `High swing alert: ${growthPct}% of your wallet is in volatile/ecosystem tokens. Keeping 20–30% in USDC cushions sudden dips.`;
  } else {
    summaryTip = `Balanced core setup: ${corePct}% in SOL/staked SOL and ${stablePct}% in stable cash. Keep at least 0.02 SOL free for transaction fees.`;
  }

  const shareText = [
    `SolClear Weekly Wallet Digest (${owner.slice(0, 4)}…${owner.slice(-4)})`,
    `Total Value: ${formatMoney(totalUsd, currency, fxRates)} (${weighted24hPct >= 0 ? '+' : ''}${weighted24hPct.toFixed(1)}% 24h)`,
    `Risk Split: ${stablePct}% Stable Cash · ${corePct}% Core SOL · ${growthPct}% Ecosystem/Volatile`,
    `Top Holdings: ${holdings.slice(0, 3).map((h) => `${h.symbol} (${formatMoney(h.valueUsd, currency, fxRates)})`).join(', ')}`,
    `Takeaway: ${summaryTip}`,
    `Powered by CoinGecko API + Solana Mainnet`,
  ].join('\n');

  return {
    owner,
    totalUsd,
    weighted24hPct,
    buckets: {
      stablePct,
      corePct,
      growthPct,
      stableLabel,
      coreLabel,
      growthLabel,
      stableUsd: bucketTotals.stable,
      coreUsd: bucketTotals.core,
      growthUsd,
    },
    holdings,
    summaryTip,
    shareText,
  };
}

/**
 * Constructs a spec-compliant Solana Pay URI (`solana:<recipient>?amount=...&spl-token=...`)
 * priced live in USD via CoinGecko API so everyday people can pay bills in any Solana token.
 */
export function buildSolanaPayRequest({ recipient, amountUsd, token, tokenPriceUsd, label = 'SolClear Checkout', message = '' }) {
  const cleanRecipient = String(recipient || '').trim();
  if (!isValidSolanaAddress(cleanRecipient)) {
    throw new Error('Enter a valid recipient Solana wallet address.');
  }
  const usd = Number(amountUsd);
  if (!Number.isFinite(usd) || usd <= 0 || usd > 1_000_000) {
    throw new Error('Enter a valid USD amount between $0.01 and $1,000,000.');
  }
  const price = Number(tokenPriceUsd);
  if (!Number.isFinite(price) || price <= 0) {
    throw new Error('Live CoinGecko token price is required to calculate payment amount.');
  }

  const decimals = Math.min(token.decimals ?? 6, 6);
  const rawTokenAmount = usd / price;
  const formattedAmount =
    rawTokenAmount >= 1000
      ? rawTokenAmount.toFixed(2)
      : rawTokenAmount >= 1
        ? rawTokenAmount.toFixed(Math.min(4, decimals))
        : rawTokenAmount.toFixed(decimals);
  const cleanAmount = String(Number(formattedAmount));

  const params = new URLSearchParams();
  params.set('amount', cleanAmount);
  if (!token.isNative && token.mint) {
    params.set('spl-token', token.mint);
  }
  if (label) params.set('label', label.slice(0, 60));
  if (message) params.set('message', message.slice(0, 120));

  const uri = `solana:${cleanRecipient}?${params.toString()}`;
  return {
    recipient: cleanRecipient,
    amountUsd: usd,
    tokenSymbol: token.symbol,
    tokenMint: token.isNative ? null : token.mint,
    tokenPriceUsd: price,
    tokenAmount: Number(cleanAmount),
    tokenAmountStr: cleanAmount,
    uri,
  };
}

/**
 * Extracts a Solana mint address from popular explorer/DEX URLs for the Companion Chrome Extension.
 */
export function extractMintFromUrl(urlStr) {
  const s = String(urlStr || '').trim();
  if (!s) return null;
  const patterns = [
    /solscan\.io\/token\/([1-9A-HJ-NP-Za-km-z]{32,44})/,
    /birdeye\.so\/token\/([1-9A-HJ-NP-Za-km-z]{32,44})/,
    /jup\.ag\/swap\/[^/]+-([1-9A-HJ-NP-Za-km-z]{32,44})/,
    /jup\.ag\/tokens\/([1-9A-HJ-NP-Za-km-z]{32,44})/,
    /raydium\.io\/swap\/.*[?&](?:outputMint|inputMint)=([1-9A-HJ-NP-Za-km-z]{32,44})/,
    /pump\.fun\/(?:coin\/)?([1-9A-HJ-NP-Za-km-z]{32,44})/,
  ];
  for (const re of patterns) {
    const m = s.match(re);
    if (m && m[1]) {
      const known = findKnownTokenByMint(m[1]);
      return known ? known.mint : m[1];
    }
  }
  return null;
}
