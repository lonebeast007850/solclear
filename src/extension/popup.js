import { fetchCustomSolanaTokenMarket, fetchSolanaMarkets, fetchSolanaOnchainPool } from '../core/coingecko.js';
import { inspectMintOnchain, isValidSolanaAddress } from '../core/solanaRpc.js';
import { extractMintFromUrl, formatCompactUsd, formatMoney, scoreTokenClarity } from '../core/solclearEngine.js';
import { DEFAULT_RPC_URL, SOLANA_TOKENS, findKnownTokenByMint } from '../core/tokens.js';

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

async function runPopupCheck(query) {
  const out = document.getElementById('extResult');
  out.textContent = 'Checking Solana Mainnet + CoinGecko Onchain…';
  try {
    const markets = await fetchSolanaMarkets({});
    const known = findKnownTokenByMint(query);
    const mint = known ? known.mint : String(query || '').trim();
    if (!known && !isValidSolanaAddress(mint)) {
      throw new Error('Enter a valid Solana token mint address.');
    }
    const [onchain, customMarket, pool] = await Promise.all([
      inspectMintOnchain(mint, DEFAULT_RPC_URL),
      known ? Promise.resolve(markets.byMint[known.mint] || null) : fetchCustomSolanaTokenMarket(mint, {}),
      fetchSolanaOnchainPool(mint),
    ]);
    const market = customMarket || (pool?.priceUsd ? {
      symbol: pool.symbol,
      name: pool.name,
      priceUsd: pool.priceUsd,
      marketCapUsd: pool.marketCapUsd || pool.fdvUsd,
      volume24hUsd: pool.volume24hUsd,
      change24hPct: pool.change24hPct,
    } : null);
    const tokenMeta = known || {
      symbol: market?.symbol || pool?.symbol || 'SPL',
      name: market?.name || pool?.name || `Token ${mint.slice(0, 4)}…${mint.slice(-4)}`,
      mint,
    };
    const v = scoreTokenClarity({ tokenMeta, market, onchain, pool });
    const chg = market?.change24hPct ?? 0;
    const poolTxt = pool?.topPool?.reserveUsd ? `Pool: ${formatCompactUsd(pool.topPool.reserveUsd)}` : `Vol: ${market?.volume24hUsd ? formatCompactUsd(market.volume24hUsd) : '—'}`;
    out.innerHTML = `
      <div class="top-row">
        <div>
          <div style="font-weight:800;font-size:14px;">${esc(tokenMeta.name)} (${esc(tokenMeta.symbol)})</div>
          <div style="font-size:11px;color:#64748b;">${esc(onchain.program || 'Solana')}${pool?.topPool?.dex ? ` · ${esc(pool.topPool.dex)}` : ''}</div>
        </div>
        <div class="score ${v.level}">${v.score}/100<div style="font-size:9.5px;">${esc(v.badge)}</div></div>
      </div>
      <div class="price-row">
        <span><strong>${market?.priceUsd ? formatMoney(market.priceUsd) : 'Unlisted'}</strong> (${chg >= 0 ? '+' : ''}${chg.toFixed(1)}%)</span>
        <span>${esc(poolTxt)}</span>
      </div>
      <ul>${v.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>`;
  } catch (err) {
    out.innerHTML = `<div style="color:#b91c1c;font-size:12px;">${esc(err.message)}</div>`;
  }
}

async function init() {
  const pills = document.getElementById('extPills');
  const input = document.getElementById('extMintInput');
  const quick = ['SOL', 'JUP', 'USDC', 'BONK', 'WIF'];
  pills.innerHTML = quick
    .map((sym) => {
      const t = SOLANA_TOKENS.find((x) => x.symbol === sym);
      return `<button type="button" class="pill" data-mint="${t.mint}">${sym}</button>`;
    })
    .join('');
  pills.querySelectorAll('.pill').forEach((b) => {
    b.addEventListener('click', () => {
      input.value = b.dataset.mint;
      runPopupCheck(b.dataset.mint);
    });
  });

  document.getElementById('extForm').addEventListener('submit', (e) => {
    e.preventDefault();
    runPopupCheck(input.value);
  });

  // Auto-detect Solana token from active tab URL (Solscan / Birdeye / Jupiter / Pump.fun)
  let initialMint = SOLANA_TOKENS.find((t) => t.symbol === 'JUP').mint;
  try {
    if (typeof chrome !== 'undefined' && chrome.tabs?.query) {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      const detected = extractMintFromUrl(tab?.url || '');
      if (detected) {
        initialMint = detected;
        const note = document.getElementById('autoDetectNote');
        note.textContent = `Auto-detected token from active tab: ${detected.slice(0, 6)}…${detected.slice(-6)}`;
        note.style.display = 'block';
      }
    }
  } catch {
    // Graceful fallback outside extension context
  }

  input.value = initialMint;
  await runPopupCheck(initialMint);
}

init();
