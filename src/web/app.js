import {
  Connection,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from '@solana/web3.js';
import QRCode from 'qrcode';
import {
  clearCoinGeckoCache,
  fetchCustomSolanaTokenMarket,
  fetchDisplayFxRates,
  fetchSolanaMarkets,
  fetchSolanaOnchainPool,
  fetchTrendingLongTailPools,
} from '../core/coingecko.js';
import {
  fetchRecentWalletActivity,
  fetchWalletBalancesOnchain,
  inspectMintOnchain,
  isValidSolanaAddress,
} from '../core/solanaRpc.js';
import {
  buildShareableAppUrl,
  buildSolanaPayRequest,
  buildWalletDigest,
  computeSevenDayBacktest,
  estimateExitCashReality,
  formatCompactUsd,
  formatMoney,
  scoreTokenClarity,
} from '../core/solclearEngine.js';
import { DEFAULT_RPC_URL, DEMO_WALLETS, SOLANA_TOKENS, findKnownTokenByMint } from '../core/tokens.js';
import { downloadTokenSafetyCard, downloadWalletHealthCard } from './shareCard.js';

const SOLANA_MEMO_PROGRAM_ID = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');

const STORAGE_KEY = 'solclear_settings_v1';

const state = {
  activeTab: 'check',
  currency: 'USD',
  fxRates: { USD: 1, INR: 85, EUR: 0.92, GBP: 0.79 },
  markets: null,
  connectedWallet: null,
  selectedToken: SOLANA_TOKENS.find((t) => t.symbol === 'JUP') || SOLANA_TOKENS[0],
  checkUsdInput: 100,
  lastDigest: null,
  lastPayReq: null,
  settings: loadSettings(),
};

function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { apiKey: '', tier: 'demo', rpcUrl: DEFAULT_RPC_URL };
    const parsed = JSON.parse(raw);
    return {
      apiKey: String(parsed.apiKey || ''),
      tier: parsed.tier === 'pro' ? 'pro' : 'demo',
      rpcUrl: String(parsed.rpcUrl || DEFAULT_RPC_URL) || DEFAULT_RPC_URL,
    };
  } catch {
    return { apiKey: '', tier: 'demo', rpcUrl: DEFAULT_RPC_URL };
  }
}

function saveSettings(next) {
  state.settings = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  clearCoinGeckoCache();
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 2800);
}

function renderSparklineSvg(prices, isUp) {
  if (!Array.isArray(prices) || prices.length < 2) {
    return '<div class="spark-empty">7d chart unavailable for unindexed token</div>';
  }
  const w = 240;
  const h = 58;
  const pad = 4;
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const range = max - min || 1;
  const step = (w - pad * 2) / (prices.length - 1);
  const pts = prices
    .map((p, i) => {
      const x = (pad + i * step).toFixed(1);
      const y = (h - pad - ((p - min) / range) * (h - pad * 2)).toFixed(1);
      return `${x},${y}`;
    })
    .join(' ');
  const stroke = isUp ? '#059669' : '#dc2626';
  const fill = isUp ? 'rgba(5,150,105,0.12)' : 'rgba(220,38,38,0.10)';
  const areaPts = `${pad},${h - pad} ${pts} ${(w - pad).toFixed(1)},${h - pad}`;
  return `
    <svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" class="spark-svg" aria-label="7-day CoinGecko price trend">
      <polygon points="${areaPts}" fill="${fill}" />
      <polyline points="${pts}" fill="none" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
    </svg>`;
}

async function ensureMarkets() {
  if (!state.markets) {
    const [markets, fxRates] = await Promise.all([
      fetchSolanaMarkets(state.settings),
      fetchDisplayFxRates(state.settings),
    ]);
    state.markets = markets;
    state.fxRates = fxRates;
  }
  return state.markets;
}

// ============================================================
// TAB 1: BEFORE YOU BUY (PRE-SWAP SAFETY CHECK)
// ============================================================
async function runTokenCheck(mintOrSymbol) {
  const resultBox = document.getElementById('checkResult');
  const query = String(mintOrSymbol || '').trim();
  if (!query) return;

  resultBox.innerHTML = `
    <div class="loading-card">
      <div class="spinner"></div>
      <div>
        <strong>Inspecting Solana Mainnet &amp; CoinGecko API…</strong>
        <div class="muted">Checking onchain Mint/Freeze Authority + live market liquidity</div>
      </div>
    </div>`;

  try {
    const markets = await ensureMarkets();
    const known = findKnownTokenByMint(query);
    const mint = known ? known.mint : query;

    if (!known && !isValidSolanaAddress(mint)) {
      throw new Error('Please paste a valid Solana token address (Base58) or pick one of the popular tokens above.');
    }

    const [onchain, customMarket, pool] = await Promise.all([
      inspectMintOnchain(mint, state.settings.rpcUrl),
      known ? Promise.resolve(markets.byMint[known.mint] || null) : fetchCustomSolanaTokenMarket(mint, state.settings),
      fetchSolanaOnchainPool(mint),
    ]);

    const market = customMarket || (pool?.priceUsd
      ? {
          id: mint,
          symbol: pool.symbol || 'SPL',
          name: pool.name || `Solana Token (${mint.slice(0, 4)}…${mint.slice(-4)})`,
          image: pool.image || '',
          priceUsd: pool.priceUsd,
          marketCapUsd: pool.marketCapUsd || pool.fdvUsd || 0,
          volume24hUsd: pool.volume24hUsd || pool.topPool?.volume24hUsd || 0,
          change24hPct: pool.change24hPct || 0,
          change7dPct: null,
          athChangePct: null,
          sparkline7d: [],
        }
      : null);

    const tokenMeta = known || {
      symbol: market?.symbol || pool?.symbol || 'SPL',
      name: market?.name || pool?.name || `Solana Token (${mint.slice(0, 4)}…${mint.slice(-4)})`,
      mint,
      decimals: onchain.decimals ?? 6,
      tagline: pool?.topPool?.dex
        ? `Long-Tail SPL Token · Active on ${pool.topPool.dex}`
        : onchain.program || 'SPL Token on Solana',
    };
    state.selectedToken = tokenMeta;

    const verdict = scoreTokenClarity({ tokenMeta, market, onchain, pool });
    const exitReality = pool?.topPool?.reserveUsd
      ? estimateExitCashReality(500, pool.topPool.reserveUsd)
      : null;
    const change24h = market?.change24hPct ?? 0;
    const isUp = change24h >= 0;
    const usdAmt = Number(document.getElementById('checkUsdInput')?.value || state.checkUsdInput || 100);
    const estTokens = market?.priceUsd > 0 ? usdAmt / market.priceUsd : 0;

    // Highlight active quick or long-tail pill
    document.querySelectorAll('.token-pill, .lt-pill').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mint === mint);
    });

    const checksHtml = verdict.checks
      .map(
        (c) => `
      <div class="check-row">
        <span class="check-dot dot-${c.status}">${c.status === 'pass' ? '✓' : c.status === 'fail' ? '!' : 'i'}</span>
        <div>
          <div class="check-label">${esc(c.label)}</div>
          <div class="check-detail">${esc(c.detail)}</div>
        </div>
      </div>`
      )
      .join('');

    const bulletsHtml = verdict.bullets.map((b) => `<li>${esc(b)}</li>`).join('');
    const backtest7d = computeSevenDayBacktest(market?.sparkline7d, 100);
    const backtestLine = backtest7d
      ? `<div class="backtest-note"><strong>7-Day CoinGecko Reality Check:</strong> $100 put into ${esc(tokenMeta.symbol)} 7 days ago would be worth <strong class="num ${backtest7d.diffUsd >= 0 ? 'up' : 'down'}">${formatMoney(backtest7d.endUsd, state.currency, state.fxRates)}</strong> today (${backtest7d.pct >= 0 ? '+' : ''}${backtest7d.pct.toFixed(1)}%).</div>`
      : '';
    const exitRealityHtml = exitReality
      ? `<div class="exit-reality-box exit-${exitReality.level}">
          <strong>Real Cash-Out Reality Check (CoinGecko Onchain):</strong> ${esc(exitReality.summary)}
          ${pool?.topPool?.poolUrl ? ` <a href="${esc(pool.topPool.poolUrl)}" target="_blank" rel="noopener" style="font-weight:700;text-decoration:underline;">Inspect Pool ↗</a>` : ''}
        </div>`
      : '';

    resultBox.innerHTML = `
      <div class="verdict-card">
        <div class="verdict-top">
          <div class="tok-id">
            ${market?.image ? `<img src="${esc(market.image)}" alt="${esc(tokenMeta.symbol)}" class="tok-icon" />` : `<div class="tok-icon fallback">${esc(tokenMeta.symbol.slice(0, 3))}</div>`}
            <div>
              <div class="tok-name-row">
                <h3>${esc(tokenMeta.name)}</h3>
                <span class="sym-chip">${esc(tokenMeta.symbol)}</span>
                <span class="prog-chip">${esc(onchain.program || 'Solana')}</span>
              </div>
              <div class="tok-sub">${esc(tokenMeta.tagline || '')} · <span class="mono">${esc(mint.slice(0, 6))}…${esc(mint.slice(-6))}</span></div>
            </div>
          </div>

          <div class="score-pill score-${verdict.level}">
            <div class="score-num num">${verdict.score}<span>/100</span></div>
            <div class="score-label">${esc(verdict.badge)}</div>
          </div>
        </div>

        <div class="verdict-banner banner-${verdict.level}">
          <strong>Plain-English Verdict:</strong> ${esc(verdict.headline)}
        </div>

        <div class="metrics-strip">
          <div class="metric-box">
            <div class="m-lbl">Live Price (${esc(state.currency)})</div>
            <div class="m-val num">${market?.priceUsd ? formatMoney(market.priceUsd, state.currency, state.fxRates) : 'Unlisted'}</div>
            <div class="m-sub ${isUp ? 'up' : 'down'}">${market ? `${isUp ? '▲' : '▼'} ${Math.abs(change24h).toFixed(2)}% (24h)` : 'Not on CoinGecko'}</div>
          </div>
          <div class="metric-box">
            <div class="m-lbl">Market Size</div>
            <div class="m-val num">${market?.marketCapUsd ? formatCompactUsd(market.marketCapUsd) : '—'}</div>
            <div class="m-sub">24h Vol: ${market?.volume24hUsd ? formatCompactUsd(market.volume24hUsd) : '—'}</div>
          </div>
          <div class="metric-box">
            <div class="m-lbl">7-Day Price Trend</div>
            ${renderSparklineSvg(market?.sparkline7d, isUp)}
          </div>
        </div>

        <div class="two-col">
          <div class="panel-inner">
            <h4>What This Means For You</h4>
            <ul class="plain-list">${bulletsHtml}</ul>
            ${backtestLine}
            ${exitRealityHtml}
            ${
              market?.priceUsd > 0
                ? `<div class="quick-calc">
                    <label for="inlineCalcUsd">Quick Sanity Check — If I buy with $</label>
                    <input id="inlineCalcUsd" type="number" min="1" step="10" value="${esc(usdAmt)}" class="mini-input num" />
                    <span>→ you get <strong id="inlineCalcOut" class="num">${estTokens >= 1000 ? estTokens.toLocaleString('en-US', { maximumFractionDigits: 1 }) : estTokens.toFixed(4)} ${esc(tokenMeta.symbol)}</strong></span>
                  </div>`
                : ''
            }
            <div class="card-action-row">
              <button type="button" id="downloadTokenCardBtn" class="btn-secondary">Download Share Card (PNG)</button>
              <button type="button" id="stampMemoProofBtn" class="btn-secondary" title="Write an immutable safety check receipt on Solana Mainnet via the Memo Program">Stamp Proof Onchain (Solana Memo)</button>
            </div>
            <div id="memoStatusLine" style="display:none;"></div>
          </div>
          <div class="panel-inner">
            <h4>Live Solana Onchain + CoinGecko Checks</h4>
            <div class="checks-list">${checksHtml}</div>
          </div>
        </div>

        <div class="card-foot">
          <span>Verified live on Solana Mainnet RPC · <a href="https://solscan.io/token/${esc(mint)}" target="_blank" rel="noopener">View on Solscan ↗</a> · <button type="button" id="copyCheckLinkBtn" class="link-btn">Copy Shareable Check Link</button></span>
          <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener" class="cg-attr">Market data powered by <strong>CoinGecko API</strong> ↗</a>
        </div>
      </div>`;

    document.getElementById('copyCheckLinkBtn')?.addEventListener('click', async () => {
      const shareUrl = buildShareableAppUrl(window.location.href, { tab: 'check', mint });
      await navigator.clipboard.writeText(shareUrl);
      showToast('Shareable token safety link copied!');
    });

    document.getElementById('downloadTokenCardBtn')?.addEventListener('click', () => {
      downloadTokenSafetyCard({
        tokenMeta,
        mint,
        verdict,
        market,
        pool,
        exitReality,
        currency: state.currency,
        fxRates: state.fxRates,
      });
      showToast(`Downloaded ${tokenMeta.symbol} visual safety card (PNG)!`);
    });

    document.getElementById('stampMemoProofBtn')?.addEventListener('click', () => {
      stampSafetyProofOnchain({ tokenMeta, mint, verdict, onchain, pool });
    });

    const inlineInput = document.getElementById('inlineCalcUsd');
    if (inlineInput && market?.priceUsd > 0) {
      inlineInput.addEventListener('input', () => {
        const v = Math.max(0, Number(inlineInput.value) || 0);
        state.checkUsdInput = v;
        const out = v / market.priceUsd;
        const outEl = document.getElementById('inlineCalcOut');
        if (outEl) {
          outEl.textContent = `${out >= 1000 ? out.toLocaleString('en-US', { maximumFractionDigits: 1 }) : out.toFixed(4)} ${tokenMeta.symbol}`;
        }
      });
    }
  } catch (err) {
    resultBox.innerHTML = `<div class="error-card"><strong>Could not inspect token:</strong> ${esc(err.message)}</div>`;
  }
}

// ============================================================
// TAB 2: MY WALLET DIGEST (PLAIN-ENGLISH PORTFOLIO)
// ============================================================
async function runWalletDigest(address) {
  const box = document.getElementById('walletResult');
  const cleanAddr = String(address || '').trim();
  if (!cleanAddr) return;

  box.innerHTML = `
    <div class="loading-card">
      <div class="spinner"></div>
      <div>
        <strong>Reading Solana Mainnet wallet balances &amp; CoinGecko prices…</strong>
        <div class="muted">Single non-indexed getMultipleAccounts check across SOL + 12 major SPL tokens</div>
      </div>
    </div>`;

  try {
    const [markets, chainData, recentTxs] = await Promise.all([
      ensureMarkets(),
      fetchWalletBalancesOnchain(cleanAddr, state.settings.rpcUrl),
      fetchRecentWalletActivity(cleanAddr, state.settings.rpcUrl, 5),
    ]);

    const digest = buildWalletDigest({
      owner: chainData.owner,
      balances: chainData.balances,
      marketsByMint: markets.byMint,
      fxRates: state.fxRates,
      currency: state.currency,
    });
    state.lastDigest = digest;

    const isUp = digest.weighted24hPct >= 0;
    const rowsHtml = digest.holdings
      .map((h) => {
        const up = h.change24hPct >= 0;
        return `
        <tr>
          <td>
            <div class="hold-tok">
              ${h.image ? `<img src="${esc(h.image)}" alt="${esc(h.symbol)}" class="mini-icon" />` : `<span class="mini-icon fallback">${esc(h.symbol.slice(0, 2))}</span>`}
              <div>
                <strong>${esc(h.symbol)}</strong>
                <div class="muted-xs">${esc(h.name)}</div>
              </div>
            </div>
          </td>
          <td class="num">${h.amount >= 1000 ? h.amount.toLocaleString('en-US', { maximumFractionDigits: 2 }) : h.amount.toFixed(4)}</td>
          <td class="num">${formatMoney(h.priceUsd, state.currency, state.fxRates)}</td>
          <td class="num ${up ? 'up' : 'down'}">${up ? '+' : ''}${h.change24hPct.toFixed(2)}%</td>
          <td class="num" style="text-align:right;font-weight:700;">${formatMoney(h.valueUsd, state.currency, state.fxRates)}</td>
        </tr>`;
      })
      .join('');

    box.innerHTML = `
      <div class="verdict-card">
        <div class="verdict-top">
          <div>
            <div class="m-lbl">Live Solana Mainnet Portfolio (${esc(digest.owner.slice(0, 6))}…${esc(digest.owner.slice(-6))})</div>
            <div class="big-total num">${formatMoney(digest.totalUsd, state.currency, state.fxRates)}
              <span class="delta-badge ${isUp ? 'up-bg' : 'down-bg'}">${isUp ? '▲' : '▼'} ${Math.abs(digest.weighted24hPct).toFixed(2)}% (24h)</span>
            </div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button id="downloadWalletCardBtn" class="btn-secondary">Download Card (PNG)</button>
            <button id="copyDigestBtn" class="btn-secondary">Copy Weekly Digest</button>
          </div>
        </div>

        <div class="verdict-banner banner-safe" style="margin-top:12px;">
          <strong>Plain-English Health Takeaway:</strong> ${esc(digest.summaryTip)}
        </div>

        <div class="risk-bar-wrap">
          <div class="risk-legend">
            <span><i class="swatch s-stable"></i> Stable Cash: <strong>${esc(digest.buckets.stableLabel || `${digest.buckets.stablePct}%`)}</strong> (${formatMoney(digest.buckets.stableUsd, state.currency, state.fxRates)})</span>
            <span><i class="swatch s-core"></i> Core SOL: <strong>${esc(digest.buckets.coreLabel || `${digest.buckets.corePct}%`)}</strong> (${formatMoney(digest.buckets.coreUsd, state.currency, state.fxRates)})</span>
            <span><i class="swatch s-growth"></i> Ecosystem &amp; Volatile: <strong>${esc(digest.buckets.growthLabel || `${digest.buckets.growthPct}%`)}</strong> (${formatMoney(digest.buckets.growthUsd, state.currency, state.fxRates)})</span>
          </div>
          <div class="risk-bar">
            <div class="rb-seg s-stable" style="width:${digest.buckets.stablePct}%"></div>
            <div class="rb-seg s-core" style="width:${digest.buckets.corePct}%"></div>
            <div class="rb-seg s-growth" style="width:${digest.buckets.growthPct}%"></div>
          </div>
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Asset</th>
                <th>Onchain Balance</th>
                <th>Live Price</th>
                <th>24h</th>
                <th style="text-align:right;">Value (${esc(state.currency)})</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>

        ${
          recentTxs.length > 0
            ? `<div class="recent-txs">
                <div class="m-lbl" style="margin-bottom:6px;">Latest Verified Solana Mainnet Transactions (${recentTxs.length})</div>
                <div class="tx-chips">
                  ${recentTxs
                    .map(
                      (tx) =>
                        `<a href="https://solscan.io/tx/${esc(tx.signature)}" target="_blank" rel="noopener" class="tx-chip">${tx.ok ? '✓' : '!'} <span class="mono">${esc(tx.signature.slice(0, 6))}…${esc(tx.signature.slice(-4))}</span>${tx.blockTime ? ` · ${esc(tx.blockTime.slice(0, 10))}` : ''} ↗</a>`
                    )
                    .join('')}
                </div>
              </div>`
            : ''
        }

        <div class="card-foot">
          <span>Solana Mainnet Slot #${chainData.slot ? chainData.slot.toLocaleString('en-US') : 'Live'} · <a href="https://solscan.io/account/${esc(digest.owner)}" target="_blank" rel="noopener">Inspect on Solscan ↗</a> · <button type="button" id="copyWalletLinkBtn" class="link-btn">Share Wallet View</button></span>
          <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener" class="cg-attr">Valuations powered by <strong>CoinGecko API</strong> ↗</a>
        </div>
      </div>`;

    document.getElementById('copyWalletLinkBtn')?.addEventListener('click', async () => {
      const shareUrl = buildShareableAppUrl(window.location.href, { tab: 'wallet', addr: digest.owner });
      await navigator.clipboard.writeText(shareUrl);
      showToast('Shareable wallet digest link copied!');
    });

    document.getElementById('downloadWalletCardBtn')?.addEventListener('click', () => {
      downloadWalletHealthCard({
        address: digest.owner,
        digest,
        currency: state.currency,
        fxRates: state.fxRates,
      });
      showToast('Downloaded visual Wallet Health Card (PNG)!');
    });

    document.getElementById('copyDigestBtn')?.addEventListener('click', async () => {
      await navigator.clipboard.writeText(digest.shareText);
      showToast('Plain-English weekly digest copied!');
    });
  } catch (err) {
    box.innerHTML = `<div class="error-card"><strong>Could not load wallet:</strong> ${esc(err.message)}</div>`;
  }
}

// ============================================================
// TAB 3: PAY IN ANY TOKEN (SOLANA PAY CHECKOUT)
// ============================================================
async function updateSolanaPayPreview() {
  const recipient = document.getElementById('payRecipient')?.value.trim() || '';
  const amountUsd = Number(document.getElementById('payAmountUsd')?.value || 0);
  const tokenSym = document.getElementById('payTokenSelect')?.value || 'SOL';
  const memo = document.getElementById('payMemo')?.value.trim() || 'Dinner & coffee split';
  const out = document.getElementById('payPreviewBox');

  if (!recipient || !amountUsd) return;

  try {
    const markets = await ensureMarkets();
    const token = SOLANA_TOKENS.find((t) => t.symbol === tokenSym) || SOLANA_TOKENS[0];
    const market = markets.byMint[token.mint];
    const priceUsd = market?.priceUsd || (token.isRegulatedStable ? 1 : 0);

    const req = buildSolanaPayRequest({
      recipient,
      amountUsd,
      token,
      tokenPriceUsd: priceUsd,
      label: 'SolClear Pay',
      message: memo,
    });
    state.lastPayReq = req;

    out.innerHTML = `
      <div class="pay-card-live">
        <div class="qr-col">
          <canvas id="solanaPayQr" width="210" height="210"></canvas>
          <div class="qr-cap">Scan with Phantom or Solflare mobile</div>
        </div>
        <div class="pay-info">
          <div class="badge-soft">Live CoinGecko Conversion Rate</div>
          <div class="pay-big num">${esc(req.tokenAmountStr)} ${esc(req.tokenSymbol)}</div>
          <div class="pay-eq">≈ <strong>${formatMoney(req.amountUsd, state.currency, state.fxRates)}</strong> (1 ${esc(req.tokenSymbol)} = ${formatMoney(req.tokenPriceUsd, state.currency, state.fxRates)})</div>
          <div class="pay-meta">
            <div><strong>Recipient:</strong> <span class="mono">${esc(req.recipient.slice(0, 8))}…${esc(req.recipient.slice(-8))}</span></div>
            <div><strong>Note:</strong> ${esc(memo)}</div>
            <div><strong>Solana Pay URI:</strong> <code class="uri-preview">${esc(req.uri)}</code></div>
          </div>
          <div class="pay-actions">
            <button id="copyPayUriBtn" class="btn-secondary">Copy Solana Pay URI</button>
            <button id="copyPayLinkBtn" class="btn-secondary">Share Invoice Link</button>
            ${
              token.isNative
                ? `<button id="sendPhantomSolBtn" class="btn-primary">Pay ${esc(req.tokenAmountStr)} SOL via Wallet</button>`
                : `<a href="${esc(req.uri)}" class="btn-primary" style="text-decoration:none;">Open in Solana Wallet ↗</a>`
            }
          </div>
          <div class="card-foot" style="margin-top:12px;padding-top:10px;">
            <span>Zero platform fee · Standard Solana Pay URI</span>
            <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener" class="cg-attr">Rate by <strong>CoinGecko API</strong> ↗</a>
          </div>
        </div>
      </div>`;

    const canvas = document.getElementById('solanaPayQr');
    if (canvas) {
      await QRCode.toCanvas(canvas, req.uri, {
        width: 210,
        margin: 2,
        color: { dark: '#0f172a', light: '#ffffff' },
      });
    }

    document.getElementById('copyPayUriBtn')?.addEventListener('click', async () => {
      await navigator.clipboard.writeText(req.uri);
      showToast('Solana Pay URI copied!');
    });

    document.getElementById('copyPayLinkBtn')?.addEventListener('click', async () => {
      const shareUrl = buildShareableAppUrl(window.location.href, {
        tab: 'pay',
        to: req.recipient,
        usd: req.amountUsd,
        token: req.tokenSymbol,
        note: memo,
      });
      await navigator.clipboard.writeText(shareUrl);
      showToast('Shareable SolClear invoice link copied!');
    });

    document.getElementById('sendPhantomSolBtn')?.addEventListener('click', async () => {
      await executePhantomSolPayment(req);
    });
  } catch (err) {
    out.innerHTML = `<div class="error-card">${esc(err.message)}</div>`;
  }
}

function getDetectedSolanaProvider() {
  if (window.phantom?.solana?.isPhantom) return { name: 'Phantom', provider: window.phantom.solana };
  if (window.solflare?.isSolflare) return { name: 'Solflare', provider: window.solflare };
  if (window.backpack?.solana) return { name: 'Backpack', provider: window.backpack.solana };
  if (window.solana) return { name: 'Solana Wallet', provider: window.solana };
  return null;
}

async function executePhantomSolPayment(req) {
  const detected = getDetectedSolanaProvider();
  if (!detected) {
    showToast('No browser wallet detected — scan the Solana Pay QR on Phantom/Solflare mobile!');
    return;
  }
  const { provider, name } = detected;
  try {
    const resp = await provider.connect();
    const fromPubkey = new PublicKey((resp?.publicKey || provider.publicKey).toString());
    const toPubkey = new PublicKey(req.recipient);
    const connection = new Connection(state.settings.rpcUrl || DEFAULT_RPC_URL, 'confirmed');
    const { blockhash } = await connection.getLatestBlockhash('confirmed');
    const tx = new Transaction({ recentBlockhash: blockhash, feePayer: fromPubkey }).add(
      SystemProgram.transfer({
        fromPubkey,
        toPubkey,
        lamports: Math.round(req.tokenAmount * LAMPORTS_PER_SOL),
      })
    );
    const signed = await provider.signAndSendTransaction(tx);
    const sig = typeof signed === 'string' ? signed : signed?.signature || '';
    showToast(`Sent via ${name}! Sig: ${sig.slice(0, 10)}…`);
  } catch (err) {
    showToast(`Wallet cancelled or failed: ${err.message}`);
  }
}

async function stampSafetyProofOnchain({ tokenMeta, mint, verdict, onchain, pool }) {
  const detected = getDetectedSolanaProvider();
  const statusEl = document.getElementById('memoStatusLine');
  if (!detected) {
    showToast('Connect Phantom, Solflare, or Backpack wallet to stamp an immutable Solana Mainnet Memo proof!');
    return;
  }
  const { provider, name } = detected;
  try {
    const resp = await provider.connect();
    const payer = new PublicKey((resp?.publicKey || provider.publicKey).toString());
    const mintFlag = onchain?.mintAuthority ? 'ActiveMint' : 'MintRevoked';
    const poolStr = pool?.topPool?.reserveUsd ? formatCompactUsd(pool.topPool.reserveUsd) : 'NA';
    const memoPayload = `SolClear|v2|${tokenMeta.symbol}|${mint.slice(0, 8)}|Score:${verdict.score}/100|${mintFlag}|Pool:${poolStr}|CoinGecko`;
    const memoBytes = new TextEncoder().encode(memoPayload);

    const connection = new Connection(state.settings.rpcUrl || DEFAULT_RPC_URL, 'confirmed');
    const { blockhash } = await connection.getLatestBlockhash('confirmed');
    const memoIx = new TransactionInstruction({
      keys: [{ pubkey: payer, isSigner: true, isWritable: true }],
      programId: SOLANA_MEMO_PROGRAM_ID,
      data: memoBytes,
    });
    const tx = new Transaction({ recentBlockhash: blockhash, feePayer: payer }).add(memoIx);
    const signed = await provider.signAndSendTransaction(tx);
    const sig = typeof signed === 'string' ? signed : signed?.signature || '';
    if (statusEl && sig) {
      statusEl.style.display = 'block';
      statusEl.innerHTML = `Stamped on Solana Mainnet via ${esc(name)}: <a href="https://solscan.io/tx/${esc(sig)}" target="_blank" rel="noopener" style="text-decoration:underline;">View Proof Tx ↗</a>`;
    }
    showToast(`Safety proof stamped on Solana Mainnet via ${name}!`);
  } catch (err) {
    showToast(`Memo proof cancelled or failed: ${err.message}`);
  }
}

async function connectBrowserWallet() {
  const detected = getDetectedSolanaProvider();
  if (!detected) {
    showToast('Phantom/Solflare/Backpack not detected — paste any Solana address or click Demo Wallet!');
    switchTab('wallet');
    return;
  }
  try {
    const res = await detected.provider.connect();
    const addr = (res?.publicKey || detected.provider.publicKey).toString();
    state.connectedWallet = addr;
    const btn = document.getElementById('connectWalletBtn');
    if (btn) btn.textContent = `${addr.slice(0, 4)}…${addr.slice(-4)} ✓`;
    const walletInput = document.getElementById('walletInput');
    if (walletInput) walletInput.value = addr;
    const payRecipient = document.getElementById('payRecipient');
    if (payRecipient) payRecipient.value = addr;
    showToast(`${detected.name} connected!`);
    switchTab('wallet');
    await runWalletDigest(addr);
  } catch (err) {
    showToast(`Connection cancelled: ${err.message}`);
  }
}

function switchTab(tabId) {
  state.activeTab = tabId;
  document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabId));
  document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `panel-${tabId}`));
  if (tabId === 'pay' && !state.lastPayReq) {
    updateSolanaPayPreview();
  }
  if (tabId === 'wallet' && !state.lastDigest) {
    const input = document.getElementById('walletInput');
    if (input && input.value) runWalletDigest(input.value);
  }
}

function initQuickPills() {
  const wrap = document.getElementById('quickTokenPills');
  if (!wrap) return;
  const featured = ['SOL', 'JUP', 'USDC', 'BONK', 'PYTH', 'WIF', 'RAY', 'JTO'];
  wrap.innerHTML = featured
    .map((sym) => {
      const t = SOLANA_TOKENS.find((x) => x.symbol === sym);
      return `<button type="button" class="token-pill" data-mint="${esc(t.mint)}">${esc(t.symbol)}</button>`;
    })
    .join('');

  wrap.querySelectorAll('.token-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      const input = document.getElementById('mintSearchInput');
      if (input) input.value = btn.dataset.mint;
      runTokenCheck(btn.dataset.mint);
    });
  });

  // Populate Pay token selector
  const sel = document.getElementById('payTokenSelect');
  if (sel) {
    const payOpts = ['SOL', 'USDC', 'JUP', 'BONK', 'PYTH', 'WIF', 'RAY'];
    sel.innerHTML = payOpts.map((s) => `<option value="${s}">${s}</option>`).join('');
  }
}

function initSettingsModal() {
  const modal = document.getElementById('settingsModal');
  const openBtn = document.getElementById('openSettingsBtn');
  const closeBtn = document.getElementById('closeSettingsBtn');
  const form = document.getElementById('settingsForm');

  openBtn?.addEventListener('click', () => {
    document.getElementById('cgKeyInput').value = state.settings.apiKey;
    document.getElementById('cgTierSelect').value = state.settings.tier;
    document.getElementById('rpcUrlInput').value = state.settings.rpcUrl;
    modal.classList.add('open');
  });
  closeBtn?.addEventListener('click', () => modal.classList.remove('open'));
  modal?.addEventListener('click', (e) => {
    if (e.target === modal) modal.classList.remove('open');
  });

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    saveSettings({
      apiKey: document.getElementById('cgKeyInput').value.trim(),
      tier: document.getElementById('cgTierSelect').value,
      rpcUrl: document.getElementById('rpcUrlInput').value.trim() || DEFAULT_RPC_URL,
    });
    state.markets = null;
    modal.classList.remove('open');
    showToast('Settings saved locally (never leaves your browser)');
    await runTokenCheck(state.selectedToken.mint);
  });
}

async function bootstrap() {
  initQuickPills();
  initSettingsModal();

  // Tabs
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // Currency selector
  const currSel = document.getElementById('currencySelect');
  currSel?.addEventListener('change', async () => {
    state.currency = currSel.value;
    if (state.activeTab === 'check') await runTokenCheck(state.selectedToken.mint);
    if (state.activeTab === 'wallet' && state.lastDigest) await runWalletDigest(state.lastDigest.owner);
    if (state.activeTab === 'pay') await updateSolanaPayPreview();
  });

  // Wallet connect
  document.getElementById('connectWalletBtn')?.addEventListener('click', connectBrowserWallet);

  // Tab 1 form
  document.getElementById('tokenCheckForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    runTokenCheck(document.getElementById('mintSearchInput').value);
  });

  // Tab 2 form & demo wallet pills
  document.getElementById('walletForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    runWalletDigest(document.getElementById('walletInput').value);
  });
  const demoWrap = document.getElementById('demoWalletButtons');
  if (demoWrap) {
    demoWrap.innerHTML = DEMO_WALLETS.map(
      (d) => `<button type="button" class="demo-chip" data-addr="${esc(d.address)}">Try ${esc(d.label)}</button>`
    ).join('');
    demoWrap.querySelectorAll('.demo-chip').forEach((b) => {
      b.addEventListener('click', () => {
        document.getElementById('walletInput').value = b.dataset.addr;
        runWalletDigest(b.dataset.addr);
      });
    });
  }

  // Tab 3 live form
  ['payRecipient', 'payAmountUsd', 'payTokenSelect', 'payMemo'].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', updateSolanaPayPreview);
  });
  document.getElementById('payForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    updateSolanaPayPreview();
  });

  // Honor deep-link URL params (?tab=check&mint=... | ?tab=wallet&addr=... | ?tab=pay&to=...&usd=...&token=...&note=...)
  const qp = new URLSearchParams(window.location.search);
  const initialTab = qp.get('tab');
  const qpMint = qp.get('mint');
  const qpAddr = qp.get('addr');
  const qpTo = qp.get('to');
  const qpUsd = qp.get('usd');
  const qpToken = qp.get('token');
  const qpNote = qp.get('note');

  document.getElementById('walletInput').value = qpAddr && isValidSolanaAddress(qpAddr) ? qpAddr : DEMO_WALLETS[0].address;
  document.getElementById('payRecipient').value = qpTo && isValidSolanaAddress(qpTo) ? qpTo : DEMO_WALLETS[0].address;
  if (qpUsd && Number(qpUsd) > 0) document.getElementById('payAmountUsd').value = Number(qpUsd).toFixed(2);
  if (qpToken && SOLANA_TOKENS.some((t) => t.symbol === qpToken.toUpperCase())) {
    document.getElementById('payTokenSelect').value = qpToken.toUpperCase();
  }
  if (qpNote) document.getElementById('payMemo').value = qpNote;

  const bootMint = qpMint || state.selectedToken.mint;
  document.getElementById('mintSearchInput').value = bootMint;

  await runTokenCheck(bootMint);
  if (initialTab === 'wallet' || initialTab === 'pay') {
    switchTab(initialTab);
  }

  // Non-blocking load of live trending long-tail Solana tokens from CoinGecko Onchain (GeckoTerminal)
  fetchTrendingLongTailPools().then((items) => {
    const row = document.getElementById('trendingLongTailRow');
    const wrap = document.getElementById('trendingLongTailPills');
    if (!row || !wrap || !items.length) return;
    wrap.innerHTML = items
      .map(
        (it) =>
          `<button type="button" class="lt-pill" data-mint="${esc(it.mint)}" title="${esc(it.pair)} · Pool ${formatCompactUsd(it.reserveUsd)}">${esc(it.symbol)} · ${formatCompactUsd(it.reserveUsd)} pool</button>`
      )
      .join('');
    wrap.querySelectorAll('.lt-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        const input = document.getElementById('mintSearchInput');
        if (input) input.value = btn.dataset.mint;
        runTokenCheck(btn.dataset.mint);
      });
    });
    row.style.display = 'flex';
  });
}

bootstrap();
