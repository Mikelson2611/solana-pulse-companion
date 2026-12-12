# 💜 Solana Pulse Companion

**Plain-English Solana wallet health, token safety and a daily "why did my wallet move?" pulse — powered 100% by the CoinGecko API.**

> Built for the **Long Tail Hackathon (CoinGecko API × Solana · Superteam Earn)** — **Consumer Apps** track.

Most Solana holders aren't quants. They open a wallet, see a number go up or down, and have no idea *why*, whether the memecoin they bought can be frozen, or whether those random airdropped tokens are dangerous. Solana Pulse Companion answers one everyday question in ~1 second:

**"Is my Solana wallet okay today?"**

Paste any Solana wallet (or tap one of 3 real sample wallets) and get:

| | Feature | What the user sees |
|---|---|---|
| 🩺 | **1-click Wallet Health Card** | Total value, 24h change in $ and %, a 0–100 **Wallet Health Score** with every deduction explained in a sentence |
| 🛡️ | **Wallet Safety Check** | Consumer badges on each top holding: **Safe**, **Mint & Freeze Revoked**, **Watch Out: Mintable**, **Freeze Enabled**, **Low Liquidity**, **Wild Swings**, **Low Trust Score**, **Honeypot risk**, **Stablecoin**, **Native SOL** (hover any badge for the "why") |
| 💰 | **Am I winning or losing?** | Realized ("locked-in") vs unrealized ("on paper") profit & loss in plain English + best/worst trades |
| 📰 | **"Why did my wallet move today?" feed** | The tokens that drove today's move, live news for the coins you hold, and today's trending Solana pools — highlighted when they're in *your* wallet |
| 📸 | **Shareable dark snapshot card** | A clean card (value, 24h, health, allocation bar) with **"Data by CoinGecko API"** attribution + one-click copy of text and share link (`?w=<wallet>`) |
| 🔎 | **Where every number comes from** | Every CoinGecko endpoint called for this page, with HTTP status and latency — zero hallucinated numbers |

Read-only: no wallet connection, no signing, no private keys. Mobile-first dark UI (`#09090b`).

## Screenshots

| Wallet health | Safety badges |
|---|---|
| ![Wallet health](docs/screenshots/1-wallet-health.png) | ![Safety badges](docs/screenshots/2-safety-badges.png) |

| Daily pulse feed | Share snapshot |
|---|---|
| ![Daily pulse](docs/screenshots/3-daily-pulse-feed.png) | ![Snapshot](docs/screenshots/4-share-snapshot.png) |

## How CoinGecko API is used

All calls are made **server-side** by a tiny Express proxy (`server/coingecko.ts`). The API key lives only in `.env` on the server, is sent only in the request header, and is never logged or returned to the browser.

| Endpoint | Used for |
|---|---|
| `GET /onchain/wallets/{wallet}/balances?networks=solana` | Total value, every holding, price, value, 24h % change, pool reserve (liquidity), dust/spam detection |
| `GET /onchain/wallets/{wallet}/pnl?networks=solana` | Realized & unrealized PnL, number of tokens traded, best/worst trades |
| `GET /onchain/networks/solana/tokens/{mint}/info` | Safety scan of the 6 biggest tokens: `mint_authority`, `freeze_authority`, `is_honeypot`, `gt_score`, holder count, logo |
| `GET /onchain/networks/solana/trending_pools` | "Trending on Solana" feed, matched against the wallet's holdings |
| `GET /news?coin_id={id}` | Latest news for SOL and the user's top coins (via `coingecko_coin_id` from the balances response) |

Responses are cached for 45 seconds to stay well within rate limits.

### Wallet Health Score — custom heuristic (our methodology, not a CoinGecko metric)
Start at **100** and subtract, using only CoinGecko data:
- up to **−40** × share of wallet value in tokens whose creator can still **mint** or **freeze** (or flagged honeypot)
- up to **−25** × share of value in tokens with **< $50k liquidity**
- up to **−15** × share of value in tokens that moved **≥ 30% in 24h**
- **−5 per token** (max −15) with GeckoTerminal trust score **< 40**
- up to **−30** if one non-SOL, non-stablecoin token is **> 60%** of the wallet
- **−5 / −10** for **3+ / 15+** spam "dust" tokens worth under $1

Bands: 80+ Healthy · 60–79 Okay · 40–59 Needs attention · <40 Risky. Stablecoins (USDC/USDT/PYUSD/USD1) are not penalised for issuer freeze authority — that's by design. Not financial advice.

## How Solana is used
The whole app is about Solana consumers: any Solana wallet address (base58) is analysed using CoinGecko's Solana on-chain data — native SOL, SPL tokens, Solana token mint/freeze authorities, Solana DEX pool liquidity and trending Solana pools. Native SOL (`1111…1111`) and Wrapped SOL are recognised and labelled for users.

## Run it

```bash
git clone https://github.com/Mikelson2611/solana-pulse-companion
cd solana-pulse-companion
npm install
cp .env.example .env      # then put your CoinGecko API key in .env
npm run build
npm start                  # http://localhost:8788
```

Dev mode with hot reload: `npm run dev` (Vite on :5174, API on :8788).

`.env`:
```
COINGECKO_API_KEY=your_key      # Analyst/Pro key recommended (wallet endpoints)
COINGECKO_PLAN=pro              # or "demo"
PORT=8788
```

### API
- `GET /api/wallet/:address` → full pulse JSON (holdings, badges, health, pnl, feed, sources)
- `GET /api/samples` → the 3 sample wallets
- `GET /api/health` → server status (never exposes the key)

## Tech stack
TypeScript · Express (API proxy) · React 19 · Vite · Tailwind CSS v4 · CoinGecko Pro API.

## License
MIT — see [LICENSE](LICENSE).

---
<sub>🦎 Data by CoinGecko API · Solana Pulse Companion is read-only and not financial advice.</sub>
