# SolClear — Plain-English Solana Safety Check, Wallet Digest & Pay-in-Any-Token

> **Built for the CoinGecko × Superteam Long Tail Solana Hackathon — Consumer Apps Track (Dec 2026)**  
> Understand any Solana token, wallet, or payment in plain English — zero DeFi jargon, zero 10-tab dashboards, zero tracking.

- **Live Web App:** https://solclear-dupn.onrender.com *(deployed as a fast static web app on Render — works end-to-end out of the box!)*
- **Demo Video (1:33 Live Walkthrough):** https://x.com/lonebeast00007/status/2131710823596978402
- **Companion Browser Extension:** Manifest V3 Chrome Extension included in [`extension/`](./extension/) (auto-detects Solana mints on Solscan, Birdeye, Jupiter, Raydium, and Pump.fun)
- **Built During Hackathon Window:** Created from scratch on December 12, 2026.

---

## Screenshots (Live Solana Mainnet + CoinGecko API)

### 1. Before You Buy — Plain-English Pre-Swap Token Safety Check
![SolClear Pre-Swap Token Check](docs/screenshots/01-before-you-buy.png)

### 2. My Wallet Digest — Live Solana Balances, Risk Split & Weekly Summary
![SolClear Wallet Health Digest](docs/screenshots/02-wallet-digest.png)

### 3. Pay in Any Token — Live CoinGecko Rate + Scannable Solana Pay QR Checkout
![SolClear Pay in Any Token](docs/screenshots/03-solana-pay-qr.png)

---

## Why SolClear?

Everyday users entering Solana face three intimidating friction points:
1. **Before buying a token:** Explorers dump raw hex fields (`MintAuthority`, `FreezeAuthority`, `FDV`) without answering *"Can the creator secretly print more tokens or freeze my wallet?"*
2. **Checking their wallet:** Multi-token wallets don't explain how much is safe stable cash vs volatile tokens in plain USD/INR/EUR.
3. **Paying a friend or freelancer:** Splitting a `$25` bill in `SOL`, `JUP`, or `BONK` shouldn't require opening a calculator and typing 44-character wallet addresses manually.

**SolClear** solves all three in one calm, beginner-friendly interface — plus a 1-click companion Chrome Extension.

---

## How CoinGecko API is Used

CoinGecko API data drives every valuation, market health check, sparkline, and payment conversion across SolClear:

1. **Batched Solana Ecosystem Markets (`/api/v3/coins/markets`):**
   - Fetches real-time USD prices, 24h & 7d percentage changes, 24h trading volume, market capitalization, ATH drawdown, and 7-day price sparklines (`sparkline=true`) across `SOL`, `USDC`, `USDT`, `JUP`, `BONK`, `PYTH`, `WIF`, `RAY`, `JTO`, `RENDER`, `ORCA`, `mSOL`, and `JitoSOL` in a single cached request (60s TTL).
2. **Any Custom / Long-Tail Solana Mint Lookup (`/api/v3/simple/token_price/solana` & `/api/v3/coins/solana/contract/{mint}`):**
   - When a user pastes any arbitrary Solana SPL token mint address (or opens a token page in the Chrome Extension), SolClear queries CoinGecko's Solana contract endpoints for live USD price, market cap, 24h volume, and token metadata to compute liquidity & volatility risk.
3. **Multi-Currency Consumer FX (`/api/v3/simple/price`):**
   - Pulls live `USD`, `INR`, `EUR`, and `GBP` display rates so global newcomers can read prices and wallet totals in their home currency.
4. **Live Checkout Pricing:**
   - Powers the exact real-time USD → `SOL` / `USDC` / `JUP` / `BONK` / `PYTH` / `WIF` / `RAY` token amount inside the Solana Pay QR checkout.
5. **Flexible Key Support & Clean Hygiene:**
   - Works out of the box with CoinGecko's public API and optionally accepts a CoinGecko Demo (`x-cg-demo-api-key`) or Analyst/Pro (`x-cg-pro-api-key`) key locally via the in-app **API Settings** modal (stored strictly in browser `localStorage` — **zero API keys committed to the repo**).

---

## How Solana is Used

SolClear integrates directly with **Solana Mainnet** (`@solana/web3.js`) and **Solana Wallets / Solana Pay**:

1. **Live Onchain Token Authority Audit (`getAccountInfo` with `jsonParsed`):**
   - Reads the live SPL Token / Token-2022 mint account on Solana Mainnet to verify whether `mintAuthority` and `freezeAuthority` are revoked (`null`) or still active, distinguishing legitimate regulated stablecoin issuers (`USDC` by Circle, `USDT` by Tether) from unsafe active authorities on regular tokens.
2. **Deterministic ATA Derivation & Live Mainnet Wallet Valuation (`PublicKey.findProgramAddressSync` + `getMultipleAccounts`):**
   - Connects directly to **Phantom / Solflare** (`window.solana`) or lets anyone paste any public Solana address (with 1-click demo wallets like `toly.sol`).
   - Derives Associated Token Account (ATA) PDAs for major SPL tokens and queries live onchain SOL lamports + SPL balances in fast chunked `getMultipleAccounts` RPC calls (zero indexed-scan blocks!).
3. **Spec-Compliant Solana Pay Checkout & Direct Wallet Payment:**
   - Generates real scannable `solana:<recipient>?amount=<qty>&spl-token=<mint>&label=...&message=...` QR codes compatible with Phantom & Solflare mobile, plus 1-click native `SOL` `SystemProgram.transfer` signing via Phantom on desktop.

---

## Quick Start (Run Locally in 30 Seconds)

### Prerequisites
- Node.js `18+`

### Setup & Run
```bash
git clone https://github.com/lonebeast007850/solclear.git
cd solclear
cp .env.example .env.local   # Optional: works out of the box without any keys!
npm install
npm run build
npm run dev
```
Open **http://127.0.0.1:4300** in your browser.

### Run Automated Unit & Live Integration Tests
```bash
npm test
```
Verifies plain-English token safety scoring, wallet risk bucketing, Solana Pay URI generation, Base58 & ATA derivation, extension URL mint extraction, and live CoinGecko API + Solana Mainnet RPC responses (`5/5` tests).

### Load the Companion Chrome Extension (MV3)
1. Run `npm run build` (generates `extension/popup.bundle.js` and `extension/icons/*.png`).
2. Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select the `extension/` folder.
3. Visit any Solana token page on Solscan, Birdeye, Jupiter, or Pump.fun and click the **SolClear** icon for an instant 1-click safety check!

---

## Attribution & License

- Market prices, trading volumes, market caps, and 7-day sparklines are **Powered by [CoinGecko API](https://www.coingecko.com/en/api)** (attributed visibly in the app header, every data card, shareable digests, extension popup, and footer).
- Licensed under the **MIT License**.
