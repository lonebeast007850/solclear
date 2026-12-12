import { formatCompactUsd, formatMoney } from '../core/solclearEngine.js';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawCardBackdrop(ctx, w, h) {
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#ecfdf5');
  grad.addColorStop(0.48, '#f8fafc');
  grad.addColorStop(1, '#eef2ff');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Outer surface card
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.10)';
  ctx.shadowBlur = 36;
  ctx.shadowOffsetY = 14;
  roundRect(ctx, 44, 38, w - 88, h - 76, 28);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  roundRect(ctx, 44, 38, w - 88, h - 76, 28);
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Brand mark top-left
  const logoGrad = ctx.createLinearGradient(82, 74, 134, 126);
  logoGrad.addColorStop(0, '#10b981');
  logoGrad.addColorStop(1, '#4f46e5');
  roundRect(ctx, 82, 74, 52, 52, 14);
  ctx.fillStyle = logoGrad;
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 22px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('SC', 108, 101);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#0f172a';
  ctx.font = '800 24px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText('SolClear', 148, 92);

  ctx.fillStyle = '#64748b';
  ctx.font = '600 15px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText('Plain-English Solana Safety & Wallet Companion', 148, 117);

  // Footer attribution
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(82, h - 98);
  ctx.lineTo(w - 82, h - 98);
  ctx.stroke();

  ctx.fillStyle = '#475569';
  ctx.font = '600 15px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('Live Solana Mainnet RPC · solclear-dupn.onrender.com', 82, h - 68);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#059669';
  ctx.font = '800 15px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText('Powered by CoinGecko & GeckoTerminal API', w - 82, h - 68);
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 2) {
  const words = String(text || '').split(/\s+/);
  let line = '';
  let linesDrawn = 0;
  for (let i = 0; i < words.length; i++) {
    const test = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, y + linesDrawn * lineHeight);
      linesDrawn++;
      if (linesDrawn >= maxLines) return;
      line = words[i];
    } else {
      line = test;
    }
  }
  if (line && linesDrawn < maxLines) {
    ctx.fillText(line, x, y + linesDrawn * lineHeight);
  }
}

function triggerDownload(canvas, filename) {
  const link = document.createElement('a');
  link.download = filename;
  link.href = canvas.toDataURL('image/png');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function downloadTokenSafetyCard({ tokenMeta, mint, verdict, market, pool, exitReality, currency, fxRates }) {
  const w = 1200;
  const h = 630;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  drawCardBackdrop(ctx, w, h);

  const palette =
    verdict.level === 'safe'
      ? { bg: '#ecfdf5', bd: '#a7f3d0', fg: '#047857' }
      : verdict.level === 'caution'
        ? { bg: '#fffbeb', bd: '#fde68a', fg: '#b45309' }
        : { bg: '#fef2f2', bd: '#fecaca', fg: '#b91c1c' };

  // Score pill top-right
  roundRect(ctx, w - 310, 72, 228, 86, 18);
  ctx.fillStyle = palette.bg;
  ctx.fill();
  ctx.strokeStyle = palette.bd;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = palette.fg;
  ctx.font = '900 38px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(`${verdict.score}/100`, w - 196, 108);
  ctx.font = '800 15px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(verdict.badge, w - 196, 139);

  // Token Title
  ctx.textAlign = 'left';
  ctx.fillStyle = '#0f172a';
  ctx.font = '900 40px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(`${tokenMeta.name} (${tokenMeta.symbol})`, 82, 198);

  ctx.fillStyle = '#64748b';
  ctx.font = '600 16px "Consolas", "SFMono-Regular", monospace';
  ctx.fillText(`Solana Mint: ${mint}`, 82, 232);

  // Verdict Banner
  roundRect(ctx, 82, 256, w - 164, 58, 14);
  ctx.fillStyle = palette.bg;
  ctx.fill();
  ctx.strokeStyle = palette.bd;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = palette.fg;
  ctx.font = '700 19px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(`Plain-English Verdict: ${verdict.headline}`, 104, 290);

  // 3 KPI Boxes
  const priceUsd = market?.priceUsd || pool?.priceUsd || 0;
  const volUsd = market?.volume24hUsd || pool?.volume24hUsd || 0;
  const reserveUsd = pool?.topPool?.reserveUsd || 0;
  const buys = pool?.topPool?.buys24h || 0;
  const sells = pool?.topPool?.sells24h || 0;

  const boxes = [
    {
      label: `LIVE PRICE (${currency})`,
      val: priceUsd ? formatMoney(priceUsd, currency, fxRates) : 'Unlisted',
      sub: `24h Vol: ${volUsd ? formatCompactUsd(volUsd) : '—'}`,
    },
    {
      label: 'TOP DEX POOL LIQUIDITY',
      val: reserveUsd ? formatCompactUsd(reserveUsd) : 'Mainnet Verified',
      sub: buys + sells > 0 ? `${buys} buys · ${sells} sells (24h)` : 'CoinGecko Onchain',
    },
    {
      label: '$500 REAL EXIT CHECK',
      val: exitReality ? `${exitReality.slippagePct.toFixed(2)}% impact` : verdict.badge,
      sub: exitReality ? `Est. cash out: $${exitReality.estimatedOutUsd.toFixed(2)}` : 'Live Onchain Check',
    },
  ];

  const boxW = (w - 164 - 32) / 3;
  boxes.forEach((b, i) => {
    const bx = 82 + i * (boxW + 16);
    roundRect(ctx, bx, 336, boxW, 114, 16);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#64748b';
    ctx.font = '700 13px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(b.label, bx + 20, 366);

    ctx.fillStyle = '#0f172a';
    ctx.font = '900 28px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(b.val, bx + 20, 404);

    ctx.fillStyle = '#475569';
    ctx.font = '600 14px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(b.sub, bx + 20, 432);
  });

  // Top key bullet
  ctx.fillStyle = '#334155';
  ctx.font = '600 17px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  wrapText(ctx, `Key Takeaway: ${verdict.bullets[0] || verdict.headline}`, 82, 486, w - 164, 24, 2);

  const safeSym = String(tokenMeta.symbol || 'token').replace(/[^a-zA-Z0-9_-]/g, '');
  triggerDownload(canvas, `solclear-${safeSym}-safety-card.png`);
}

export function downloadWalletHealthCard({ address, digest, currency, fxRates }) {
  const w = 1200;
  const h = 630;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  drawCardBackdrop(ctx, w, h);

  // Header badge right
  roundRect(ctx, w - 318, 78, 236, 44, 22);
  ctx.fillStyle = '#ecfdf5';
  ctx.fill();
  ctx.strokeStyle = '#a7f3d0';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#047857';
  ctx.font = '800 15px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText('SOLANA WALLET DIGEST', w - 200, 102);

  // Wallet Address + Total Value
  ctx.textAlign = 'left';
  ctx.fillStyle = '#64748b';
  ctx.font = '700 16px "Consolas", "SFMono-Regular", monospace';
  ctx.fillText(`WALLET: ${address.slice(0, 8)}…${address.slice(-8)}`, 82, 178);

  ctx.fillStyle = '#0f172a';
  ctx.font = '900 54px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(formatMoney(digest.totalUsd, currency, fxRates), 82, 236);

  const isUp = digest.weighted24hPct >= 0;
  ctx.fillStyle = isUp ? '#059669' : '#dc2626';
  ctx.font = '800 22px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(
    `${isUp ? '▲' : '▼'} ${Math.abs(digest.weighted24hPct).toFixed(2)}% (24h weighted)`,
    82,
    276
  );

  // Risk Split Bar
  const barX = 82;
  const barY = 310;
  const barW = w - 164;
  const barH = 22;
  roundRect(ctx, barX, barY, barW, barH, 11);
  ctx.fillStyle = '#e2e8f0';
  ctx.fill();

  let curX = barX;
  const segs = [
    { pct: digest.buckets.stablePct, color: '#10b981' },
    { pct: digest.buckets.corePct, color: '#6366f1' },
    { pct: digest.buckets.growthPct, color: '#f59e0b' },
  ];
  segs.forEach((seg) => {
    const sw = Math.max(0, (seg.pct / 100) * barW);
    if (sw > 0) {
      ctx.fillStyle = seg.color;
      ctx.fillRect(curX, barY, sw, barH);
      curX += sw;
    }
  });

  ctx.fillStyle = '#334155';
  ctx.font = '700 16px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(
    `Stable Cash: ${digest.buckets.stableLabel}   ·   Core SOL: ${digest.buckets.coreLabel}   ·   Ecosystem & Volatile: ${digest.buckets.growthLabel}`,
    82,
    358
  );

  // Takeaway box
  roundRect(ctx, 82, 386, w - 164, 114, 16);
  ctx.fillStyle = '#f0fdf4';
  ctx.fill();
  ctx.strokeStyle = '#bbf7d0';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#166534';
  ctx.font = '800 15px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText('PLAIN-ENGLISH HEALTH TAKEAWAY', 106, 416);

  ctx.fillStyle = '#0f172a';
  ctx.font = '600 18px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  wrapText(ctx, digest.summaryTip, 106, 448, w - 212, 26, 2);

  triggerDownload(canvas, `solclear-wallet-${address.slice(0, 6)}.png`);
}
