import { SOLANA_TOKENS } from './tokens.js';

const CACHE_TTL_MS = 60_000;
const cache = new Map();

function getCached(key) {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.ts > CACHE_TTL_MS) {
    cache.delete(key);
    return null;
  }
  return hit.data;
}

function setCached(key, data) {
  cache.set(key, { ts: Date.now(), data });
  return data;
}

export function clearCoinGeckoCache() {
  cache.clear();
}

function buildCgRequest(pathAndQuery, config = {}) {
  const apiKey = String(config.apiKey || '').trim();
  const tier = config.tier === 'pro' ? 'pro' : 'demo';
  const base =
    apiKey && tier === 'pro'
      ? 'https://pro-api.coingecko.com/api/v3'
      : 'https://api.coingecko.com/api/v3';
  const headers = { Accept: 'application/json' };
  if (apiKey) {
    headers[tier === 'pro' ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key'] = apiKey;
  }
  return { url: `${base}${pathAndQuery}`, headers };
}

/**
 * Fetches live USD prices, 24h/7d change, volume, market cap, ATH drawdown, and 7-day sparklines
 * for all core Solana ecosystem tokens in ONE batched CoinGecko /coins/markets call.
 */
export async function fetchSolanaMarkets(config = {}, fetchImpl = fetch) {
  const cacheKey = `markets:${config.tier || 'public'}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const ids = SOLANA_TOKENS.map((t) => t.coingeckoId).join(',');
  const { url, headers } = buildCgRequest(
    `/coins/markets?vs_currency=usd&ids=${encodeURIComponent(ids)}&sparkline=true&price_change_percentage=24h,7d`,
    config
  );

  const res = await fetchImpl(url, { headers, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) {
    const errTxt = await res.text().catch(() => '');
    throw new Error(`CoinGecko /coins/markets failed (HTTP ${res.status}): ${errTxt.slice(0, 120)}`);
  }

  const list = await res.json();
  const byId = {};
  const byMint = {};
  for (const item of list) {
    const tokenMeta = SOLANA_TOKENS.find((t) => t.coingeckoId === item.id);
    const normalized = {
      id: item.id,
      symbol: (tokenMeta?.symbol || item.symbol || '').toUpperCase(),
      name: tokenMeta?.name || item.name,
      image: item.image || '',
      priceUsd: Number(item.current_price || 0),
      marketCapUsd: Number(item.market_cap || 0),
      volume24hUsd: Number(item.total_volume || 0),
      change24hPct: Number(item.price_change_percentage_24h || 0),
      change7dPct: Number(item.price_change_percentage_7d_in_currency || 0),
      athUsd: Number(item.ath || 0),
      athChangePct: Number(item.ath_change_percentage || 0),
      sparkline7d: Array.isArray(item.sparkline_in_7d?.price) ? item.sparkline_in_7d.price : [],
      lastUpdated: item.last_updated || new Date().toISOString(),
    };
    byId[item.id] = normalized;
    if (tokenMeta?.mint) byMint[tokenMeta.mint] = normalized;
  }

  return setCached(cacheKey, { byId, byMint, list, fetchedAt: new Date().toISOString() });
}

/**
 * Fetches live FX rates (USD -> INR, EUR, GBP) via CoinGecko's /simple/price on USDC.
 */
export async function fetchDisplayFxRates(config = {}, fetchImpl = fetch) {
  const cached = getCached('fx_rates');
  if (cached) return cached;

  const { url, headers } = buildCgRequest(
    '/simple/price?ids=usd-coin&vs_currencies=usd,inr,eur,gbp',
    config
  );
  try {
    const res = await fetchImpl(url, { headers, signal: AbortSignal.timeout(8_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const row = data['usd-coin'] || {};
    const rates = {
      USD: 1,
      INR: Number(row.inr) || 85,
      EUR: Number(row.eur) || 0.92,
      GBP: Number(row.gbp) || 0.79,
    };
    return setCached('fx_rates', rates);
  } catch {
    return { USD: 1, INR: 85, EUR: 0.92, GBP: 0.79 };
  }
}

/**
 * Looks up ANY single custom/long-tail Solana SPL token mint via CoinGecko's
 * /simple/token_price/solana (1 address per request — fully compatible with Free Public API)
 * and enriches with /coins/solana/contract/<mint> when available.
 */
export async function fetchCustomSolanaTokenMarket(mintAddress, config = {}, fetchImpl = fetch) {
  const mint = String(mintAddress || '').trim();
  const cacheKey = `custom_mint:${mint}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const { url, headers } = buildCgRequest(
    `/simple/token_price/solana?contract_addresses=${encodeURIComponent(mint)}&vs_currencies=usd&include_24hr_change=true&include_24hr_vol=true&include_market_cap=true`,
    config
  );

  const res = await fetchImpl(url, { headers, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) {
    throw new Error(`CoinGecko token lookup failed (HTTP ${res.status})`);
  }
  const json = await res.json();
  const row = json[mint] || json[mint.toLowerCase()] || null;
  if (!row || typeof row.usd !== 'number') {
    return setCached(cacheKey, null);
  }

  let name = `Token ${mint.slice(0, 4)}…${mint.slice(-4)}`;
  let symbol = 'SPL';
  let image = '';
  let athChangePct = null;

  // Optional best-effort metadata enrichment from /coins/solana/contract/<mint>
  try {
    const metaReq = buildCgRequest(
      `/coins/solana/contract/${encodeURIComponent(mint)}?localization=false&tickers=false&community_data=false&developer_data=false`,
      config
    );
    const metaRes = await fetchImpl(metaReq.url, { headers: metaReq.headers, signal: AbortSignal.timeout(7_000) });
    if (metaRes.ok) {
      const meta = await metaRes.json();
      if (meta?.name) name = meta.name;
      if (meta?.symbol) symbol = String(meta.symbol).toUpperCase();
      if (meta?.image?.small || meta?.image?.thumb) image = meta.image.small || meta.image.thumb;
      if (typeof meta?.market_data?.ath_change_percentage?.usd === 'number') {
        athChangePct = meta.market_data.ath_change_percentage.usd;
      }
    }
  } catch {
    // Graceful fallback if rate-limited on secondary metadata endpoint
  }

  return setCached(cacheKey, {
    id: mint,
    symbol,
    name,
    image,
    priceUsd: Number(row.usd || 0),
    marketCapUsd: Number(row.usd_market_cap || 0),
    volume24hUsd: Number(row.usd_24h_vol || 0),
    change24hPct: Number(row.usd_24h_change || 0),
    change7dPct: null,
    athChangePct,
    sparkline7d: [],
    lastUpdated: new Date().toISOString(),
  });
}

const GECKO_TERMINAL_BASE = 'https://api.geckoterminal.com/api/v2';

/**
 * Fetches live CoinGecko Onchain (GeckoTerminal API v2) DEX pool liquidity, 24h buy/sell counts,
 * pool age, and live price for ANY Solana mint — including brand-new long-tail Pump.fun / Raydium tokens.
 */
export async function fetchSolanaOnchainPool(mintAddress, fetchImpl = fetch) {
  const mint = String(mintAddress || '').trim();
  if (!mint) return null;
  const cacheKey = `gt_pool:${mint}`;
  const cached = getCached(cacheKey);
  if (cached !== null) return cached;

  try {
    const url = `${GECKO_TERMINAL_BASE}/networks/solana/tokens/${encodeURIComponent(mint)}?include=top_pools`;
    const res = await fetchImpl(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(9_000),
    });
    if (!res.ok) return setCached(cacheKey, null);
    const json = await res.json();
    const tokenAttrs = json?.data?.attributes || null;
    if (!tokenAttrs) return setCached(cacheKey, null);

    const pools = Array.isArray(json?.included)
      ? json.included.filter((item) => item?.type === 'pool' && item?.attributes)
      : [];
    // Pick the deepest verified pool by reserve_in_usd
    pools.sort(
      (a, b) => Number(b.attributes?.reserve_in_usd || 0) - Number(a.attributes?.reserve_in_usd || 0)
    );
    const topPool = pools[0] || null;
    const pAttrs = topPool?.attributes || null;
    const dexId = topPool?.relationships?.dex?.data?.id || '';
    const tx24 = pAttrs?.transactions?.h24 || {};
    const createdAt = pAttrs?.pool_created_at || null;
    const poolAgeHours = createdAt
      ? Math.max(0, (Date.now() - new Date(createdAt).getTime()) / 3_600_000)
      : null;

    const normalized = {
      source: 'CoinGecko Onchain (GeckoTerminal)',
      mint,
      name: tokenAttrs.name || '',
      symbol: String(tokenAttrs.symbol || '').toUpperCase(),
      image: tokenAttrs.image_url && tokenAttrs.image_url !== 'missing.png' ? tokenAttrs.image_url : '',
      priceUsd: Number(tokenAttrs.price_usd || pAttrs?.base_token_price_usd || 0),
      fdvUsd: Number(tokenAttrs.fdv_usd || 0),
      marketCapUsd: Number(tokenAttrs.market_cap_usd || tokenAttrs.fdv_usd || 0),
      volume24hUsd: Number(tokenAttrs.volume_usd?.h24 || pAttrs?.volume_usd?.h24 || 0),
      totalReserveUsd: Number(tokenAttrs.total_reserve_in_usd || pAttrs?.reserve_in_usd || 0),
      change24hPct: Number(pAttrs?.price_change_percentage?.h24 || 0),
      topPool: pAttrs
        ? {
            address: pAttrs.address || '',
            name: pAttrs.name || '',
            dex: dexId.replace(/[-_]/g, ' '),
            reserveUsd: Number(pAttrs.reserve_in_usd || 0),
            volume24hUsd: Number(pAttrs.volume_usd?.h24 || 0),
            createdAt,
            ageHours: poolAgeHours,
            buys24h: Number(tx24.buys || 0),
            sells24h: Number(tx24.sells || 0),
            buyers24h: Number(tx24.buyers || 0),
            sellers24h: Number(tx24.sellers || 0),
            poolUrl: pAttrs.address
              ? `https://www.geckoterminal.com/solana/pools/${encodeURIComponent(pAttrs.address)}`
              : '',
          }
        : null,
    };
    return setCached(cacheKey, normalized);
  } catch {
    return null;
  }
}

/**
 * Fetches live trending long-tail Solana pools from CoinGecko Onchain (GeckoTerminal API v2)
 * so everyday users and judges can 1-click audit brand-new long-tail Solana tokens live.
 */
export async function fetchTrendingLongTailPools(fetchImpl = fetch) {
  const cacheKey = 'gt_trending_solana';
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const SKIP_MINTS = new Set(SOLANA_TOKENS.map((t) => t.mint));
  try {
    const url = `${GECKO_TERMINAL_BASE}/networks/solana/trending_pools?page=1`;
    const res = await fetchImpl(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(9_000),
    });
    if (!res.ok) return [];
    const json = await res.json();
    const out = [];
    const seen = new Set();
    for (const item of json?.data || []) {
      const rawId = item?.relationships?.base_token?.data?.id || '';
      const mint = rawId.startsWith('solana_') ? rawId.slice('solana_'.length) : '';
      if (!mint || SKIP_MINTS.has(mint) || seen.has(mint)) continue;
      seen.add(mint);
      const attrs = item?.attributes || {};
      const pair = String(attrs.name || '');
      const symbol = pair.split('/')[0]?.trim() || mint.slice(0, 5);
      out.push({
        mint,
        symbol: symbol.slice(0, 12),
        pair,
        reserveUsd: Number(attrs.reserve_in_usd || 0),
        volume24hUsd: Number(attrs.volume_usd?.h24 || 0),
        change24hPct: Number(attrs.price_change_percentage?.h24 || 0),
      });
      if (out.length >= 4) break;
    }
    return setCached(cacheKey, out);
  } catch {
    return [];
  }
}
