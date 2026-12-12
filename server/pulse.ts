import { Sources, n } from "./coingecko.js";

const NATIVE_SOL = "11111111111111111111111111111111";
const WSOL = "So11111111111111111111111111111111111111112";
const STABLES: Record<string, string> = {
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: "USDC",
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: "USDT",
  "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo": "PYUSD",
  USD1ttGY1N17NEEHLmELoaybftRBUSErhqYiQzvEmuB: "USD1",
};
const LOW_LIQ_USD = 50_000;
const LOW_SCORE = 40;
const MAX_SCANNED = 6;

export const SAMPLE_WALLETS = [
  { label: "Everyday holder", note: "SOL + stablecoins, plus some airdrop dust", address: "3SFvQgCYt7t1P9rg51ypwod9UhPwkBRmFkG3ZBXUWZGt" },
  { label: "Small memecoin fan", note: "Few tokens, active on trending pools", address: "7hd66TwwzraNkTKXbuntzZtrn7QG2UVPccSPQoBXM9xD" },
  { label: "Weekend trader", note: "Mixed bag of long-tail tokens", address: "EsZiV4mFLzqoL3x4767FDaUGzKLQb97KwahjGQP2YTe7" },
];

export type BadgeTone = "good" | "info" | "warn" | "bad" | "muted";
export interface Badge { text: string; tone: BadgeTone; why: string; }
export interface Holding {
  address: string; name: string; symbol: string; kind: "native" | "stable" | "token";
  coinId: string | null; balance: number | null; priceUsd: number | null; valueUsd: number;
  share: number; change24hPct: number | null; change24hUsd: number | null; liquidityUsd: number | null;
  scanned: boolean; gtScore: number | null; mintAuthority: string | null; freezeAuthority: string | null;
  honeypot: string | null; holdersCount: number | null; top10Pct: number | null; badges: Badge[]; image: string | null;
}
export interface Deduction { points: number; reason: string; }
export interface FeedItem { kind: "news" | "trending"; title: string; url: string; source: string; at: string | null; matches: string[]; detail?: string; }

const shortAddr = (a: string) => a.slice(0, 4) + "…" + a.slice(-4);
const usd = (v: number) => (v < 0 ? "-$" : "$") + Math.abs(v).toLocaleString("en-US", { maximumFractionDigits: Math.abs(v) < 10 ? 2 : 0 });

export function isSolanaAddress(a: string) { return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a); }

export async function walletPulse(address: string) {
  const src = new Sources();
  const [bal, pnl] = await Promise.all([
    src.get("Wallet balances", "/onchain/wallets/" + address + "/balances?networks=solana"),
    src.get("Wallet profit & loss", "/onchain/wallets/" + address + "/pnl?networks=solana"),
  ]);
  const ba = bal?.data?.attributes;
  if (!ba) return { ok: false as const, address, error: "CoinGecko returned no wallet data for this address. Double-check it is a Solana wallet address.", sources: src.list };

  const totalValue = n(ba.total_value_usd) ?? 0;
  const raw: any[] = Array.isArray(ba.balances) ? ba.balances : [];
  const all = raw.map((b) => {
    const addr = String(b.address);
    const kind: Holding["kind"] = addr === NATIVE_SOL ? "native" : STABLES[addr] ? "stable" : "token";
    const value = n(b.value_usd) ?? 0;
    const pct = n(b.h24_price_change_percentage);
    // value 24h ago = value / (1 + pct/100)  ->  change = value - that
    const chg = pct === null || pct <= -100 ? null : value - value / (1 + pct / 100);
    const h: Holding = {
      address: addr, name: String(b.name ?? "Unknown"), symbol: String(b.symbol ?? "?"), kind,
      coinId: b.coingecko_coin_id ?? null, balance: n(b.balance), priceUsd: n(b.price_usd), valueUsd: value,
      share: totalValue > 0 ? value / totalValue : 0, change24hPct: pct, change24hUsd: chg,
      liquidityUsd: n(b.total_reserve_in_usd), scanned: false, gtScore: null, mintAuthority: null, freezeAuthority: null,
      honeypot: null, holdersCount: null, top10Pct: null, badges: [], image: null,
    };
    if (addr === WSOL) h.name = "Wrapped SOL";
    return h;
  });
  const meaningful = all.filter((h) => h.valueUsd >= 1).sort((a, b) => b.valueUsd - a.valueUsd);
  const dust = all.filter((h) => h.valueUsd < 1);

  // ---- Safety scan of the biggest non-native tokens ----
  const toScan = meaningful.filter((h) => h.kind !== "native").slice(0, MAX_SCANNED);
  const infos = await Promise.all(toScan.map((h) => src.get("Token safety: " + h.symbol, "/onchain/networks/solana/tokens/" + h.address + "/info")));
  toScan.forEach((h, i) => {
    const a = infos[i]?.data?.attributes;
    if (!a) return;
    h.scanned = true;
    h.gtScore = n(a.gt_score);
    h.mintAuthority = a.mint_authority ?? null;
    h.freezeAuthority = a.freeze_authority ?? null;
    h.honeypot = a.is_honeypot ?? null;
    h.holdersCount = n(a.holders?.count);
    h.top10Pct = n(a.holders?.distribution_percentage?.top_10);
    h.image = a.image?.small ?? a.image_url ?? null;
  });

  for (const h of meaningful) h.badges = badgesFor(h);

  // ---- Wallet Health Score (custom heuristic, fully explained) ----
  const deductions: Deduction[] = [];
  const pool = Math.max(totalValue, 1);
  const flagged = meaningful.filter((h) => h.kind === "token" && h.scanned && (h.mintAuthority === "yes" || h.freezeAuthority === "yes" || h.honeypot === "yes"));
  const flaggedShare = flagged.reduce((s, h) => s + h.valueUsd, 0) / pool;
  if (flagged.length) deductions.push({ points: Math.max(3, Math.round(40 * flaggedShare)), reason: Math.round(flaggedShare * 100) + "% of your money sits in tokens whose creator can still mint more or freeze them (" + flagged.map((h) => h.symbol).join(", ") + ")" });
  const lowLiq = meaningful.filter((h) => h.kind === "token" && h.liquidityUsd !== null && h.liquidityUsd < LOW_LIQ_USD);
  const lowLiqShare = lowLiq.reduce((s, h) => s + h.valueUsd, 0) / pool;
  if (lowLiq.length) deductions.push({ points: Math.max(3, Math.round(25 * lowLiqShare)), reason: Math.round(lowLiqShare * 100) + "% is in tokens with under " + usd(LOW_LIQ_USD) + " of trading liquidity — they can be hard to sell (" + lowLiq.slice(0, 4).map((h) => h.symbol).join(", ") + ")" });
  const lowTrust = meaningful.filter((h) => h.kind === "token" && h.scanned && h.gtScore !== null && h.gtScore < LOW_SCORE);
  if (lowTrust.length) deductions.push({ points: Math.min(15, 5 * lowTrust.length), reason: lowTrust.length + " token(s) have a low GeckoTerminal trust score (< " + LOW_SCORE + "): " + lowTrust.map((h) => h.symbol).join(", ") });
  const biggestRisky = meaningful.find((h) => h.kind === "token" && h.address !== WSOL);
  const swings = meaningful.filter((h) => h.kind === "token" && h.change24hPct !== null && Math.abs(h.change24hPct) >= 30);
  const swingShare = swings.reduce((s, h) => s + h.valueUsd, 0) / pool;
  if (swings.length) deductions.push({ points: Math.max(3, Math.round(15 * swingShare)), reason: Math.round(swingShare * 100) + "% is in tokens that moved 30%+ in a single day (" + swings.slice(0, 4).map((h) => h.symbol + " " + ((h.change24hPct ?? 0) >= 0 ? "+" : "") + (h.change24hPct ?? 0).toFixed(0) + "%").join(", ") + ") — expect wild swings" });
  if (biggestRisky && biggestRisky.share > 0.6) deductions.push({ points: Math.round(30 * biggestRisky.share), reason: "One non-SOL, non-stablecoin token (" + biggestRisky.symbol + ") is " + Math.round(biggestRisky.share * 100) + "% of the wallet — big single-token risk" });
  if (dust.length >= 3) deductions.push({ points: dust.length >= 15 ? 10 : 5, reason: dust.length + " tokens worth under $1 — often spam airdrops. Don't click their links or try to sell them." });
  const unscanned = meaningful.filter((h) => h.kind === "token" && !h.scanned).length;
  const score = Math.max(0, Math.min(100, 100 - deductions.reduce((s, d) => s + d.points, 0)));
  const band = score >= 80 ? "Healthy" : score >= 60 ? "Okay — a few things to watch" : score >= 40 ? "Needs attention" : "Risky";

  // ---- Today: why did the wallet move? ----
  const withChg = meaningful.filter((h) => h.change24hUsd !== null);
  const move24 = withChg.reduce((s, h) => s + (h.change24hUsd ?? 0), 0);
  const base24 = totalValue - move24;
  const move24Pct = base24 > 0 ? (move24 / base24) * 100 : null;
  const drivers = [...withChg].sort((a, b) => Math.abs(b.change24hUsd ?? 0) - Math.abs(a.change24hUsd ?? 0)).slice(0, 3)
    .filter((h) => Math.abs(h.change24hUsd ?? 0) >= 0.01)
    .map((h) => ({ symbol: h.symbol, usd: h.change24hUsd ?? 0, pct: h.change24hPct ?? 0 }));

  // ---- Profit & loss in plain English ----
  const pa = pnl?.data?.attributes;
  const stats: any[] = Array.isArray(pa?.token_stats) ? pa.token_stats : [];
  const realized = n(pa?.total_realized_pnl_usd);
  const unrealized = n(pa?.total_unrealized_pnl_usd);
  const ranked = stats.map((s) => ({ symbol: String(s.symbol ?? "?"), name: String(s.name ?? ""), realized: n(s.realized_pnl_usd) ?? 0, buys: n(s.total_buy_count) ?? 0, sells: n(s.total_sell_count) ?? 0 }));
  const winners = [...ranked].filter((r) => r.realized > 0).sort((a, b) => b.realized - a.realized).slice(0, 3);
  const losers = [...ranked].filter((r) => r.realized < 0).sort((a, b) => a.realized - b.realized).slice(0, 3);
  const pnlStory: string[] = [];
  if (realized !== null && (realized !== 0 || (unrealized ?? 0) !== 0)) {
    pnlStory.push(realized >= 0 ? "Across everything this wallet has sold, it has locked in " + usd(realized) + " of profit." : "Across everything this wallet has sold, it has locked in " + usd(Math.abs(realized)) + " of losses.");
    if (unrealized !== null) pnlStory.push(unrealized >= 0 ? "Tokens still held are up " + usd(unrealized) + " versus what was paid (on paper — not yet cashed out)." : "Tokens still held are down " + usd(Math.abs(unrealized)) + " versus what was paid (on paper — could still recover or fall further).");
    if (n(pa?.total_tokens)) pnlStory.push("CoinGecko tracked trading in " + Number(pa.total_tokens).toLocaleString("en-US") + " different tokens for this wallet.");
  } else {
    pnlStory.push("CoinGecko has no trading history for this wallet yet — it may only hold tokens without swapping them.");
  }

  // ---- "Why did my wallet move today?" feed: news + trending matched to holdings ----
  const coinIds = Array.from(new Set(meaningful.map((h) => h.coinId).filter((x): x is string => !!x && x !== "usd-coin" && x !== "tether"))).slice(0, 3);
  if (!coinIds.includes("solana")) coinIds.unshift("solana");
  const [trend, ...newsLists] = await Promise.all([
    src.get("Trending Solana pools", "/onchain/networks/solana/trending_pools?page=1"),
    ...coinIds.slice(0, 4).map((id) => src.get("News for " + id, "/news?coin_id=" + encodeURIComponent(id) + "&per_page=5")),
  ]);
  const symbolByCoin = new Map(meaningful.filter((h) => h.coinId).map((h) => [h.coinId as string, h.symbol]));
  const seen = new Set<string>();
  const news: FeedItem[] = [];
  newsLists.forEach((list: any, i) => {
    if (!Array.isArray(list)) return;
    for (const it of list) {
      if (!it?.title || seen.has(it.url)) continue;
      seen.add(it.url);
      const related: string[] = Array.isArray(it.related_coin_ids) ? it.related_coin_ids : [coinIds[i]];
      const matches = related.map((id) => symbolByCoin.get(id) ?? (id === "solana" ? "SOL" : null)).filter((x): x is string => !!x);
      news.push({ kind: "news", title: String(it.title), url: String(it.url), source: String(it.source_name ?? it.author ?? "News"), at: it.posted_at ?? null, matches: Array.from(new Set(matches.length ? matches : [coinIds[i] === "solana" ? "SOL" : coinIds[i]])) });
    }
  });
  news.sort((a, b) => (b.at ?? "").localeCompare(a.at ?? ""));
  const held = new Set(all.map((h) => h.address));
  const pools: any[] = Array.isArray(trend?.data) ? trend.data : [];
  const trending: FeedItem[] = pools.slice(0, 20).map((p) => {
    const base = String(p.relationships?.base_token?.data?.id ?? "").replace(/^solana_/, "");
    const a = p.attributes ?? {};
    const ch = n(a.price_change_percentage?.h24);
    const vol = n(a.volume_usd?.h24);
    const name = String(a.name ?? "Pool");
    return { kind: "trending" as const, title: name, url: "https://www.geckoterminal.com/solana/pools/" + a.address, source: "Trending on Solana", at: null,
      matches: held.has(base) ? [name.split(" / ")[0]] : [],
      detail: (ch !== null ? (ch >= 0 ? "+" : "") + ch.toFixed(1) + "% in 24h" : "") + (vol !== null ? " · " + usd(vol) + " traded" : "") };
  });
  const trendingMine = trending.filter((t) => t.matches.length);
  const trendingTop = [...trendingMine, ...trending.filter((t) => !t.matches.length)].slice(0, 6);

  const headline = buildHeadline(totalValue, move24, move24Pct, drivers, score);

  return {
    ok: true as const,
    address, shortAddress: shortAddr(address), fetchedAt: new Date().toISOString(),
    totalValue, holdingsCount: n(ba.total_holdings) ?? all.length, dustCount: dust.length, unscannedTokens: unscanned,
    holdings: meaningful.slice(0, 10),
    health: { score, band, deductions, method: "Custom heuristic (not a CoinGecko metric): start at 100 and subtract points for value held in mintable/freezable tokens, low-liquidity tokens, very volatile tokens, low GeckoTerminal trust scores, heavy single-token concentration and spam dust. Every input comes from CoinGecko API." },
    today: { moveUsd: move24, movePct: move24Pct, drivers, headline },
    pnl: { realized, unrealized, totalTokens: n(pa?.total_tokens), winners, losers, story: pnlStory },
    feed: { news: news.slice(0, 8), trending: trendingTop, trendingMatches: trendingMine.length },
    sources: src.list,
  };
}

function badgesFor(h: Holding): Badge[] {
  if (h.kind === "native") return [{ text: "Native SOL", tone: "good", why: "Solana's own coin — no token creator can mint or freeze it." }];
  const b: Badge[] = [];
  if (h.kind === "stable") b.push({ text: "Stablecoin", tone: "info", why: "Designed to stay at $1. The issuer can freeze/mint by design — normal for regulated stablecoins." });
  if (h.address === WSOL) b.push({ text: "Wrapped SOL", tone: "good", why: "SOL wrapped as a token — same value as SOL." });
  if (h.kind === "token" && h.address !== WSOL) {
    if (!h.scanned) b.push({ text: "Not scanned", tone: "muted", why: "Only the biggest " + MAX_SCANNED + " tokens are safety-scanned to keep things fast." });
    if (h.honeypot === "yes") b.push({ text: "Honeypot risk", tone: "bad", why: "CoinGecko flags this token as a possible honeypot — you may not be able to sell." });
    if (h.mintAuthority === "yes") b.push({ text: "Watch Out: Mintable", tone: "warn", why: "The creator can still print more tokens, which can dilute your holding." });
    if (h.freezeAuthority === "yes") b.push({ text: "Freeze Enabled", tone: "bad", why: "The creator can freeze token accounts — your tokens could be locked." });
    if (h.scanned && h.mintAuthority === "no" && h.freezeAuthority === "no") b.push({ text: "Mint & Freeze Revoked", tone: "good", why: "Nobody can print more of this token or freeze your balance." });
    if (h.liquidityUsd !== null && h.liquidityUsd < LOW_LIQ_USD) b.push({ text: "Low Liquidity", tone: "warn", why: "Less than $50k of liquidity in its pools — selling may move the price a lot." });
    if (h.change24hPct !== null && Math.abs(h.change24hPct) >= 30) b.push({ text: "Wild Swings", tone: "warn", why: "Moved " + h.change24hPct.toFixed(0) + "% in the last 24h — very volatile." });
    if (h.scanned && h.gtScore !== null && h.gtScore < LOW_SCORE) b.push({ text: "Low Trust Score", tone: "warn", why: "GeckoTerminal trust score " + h.gtScore.toFixed(0) + "/100 (pool, holders, info & age)." });
    if (h.scanned && !b.some((x) => x.tone === "bad" || x.tone === "warn")) b.unshift({ text: "Safe", tone: "good", why: "No red flags in CoinGecko data: mint & freeze revoked, healthy liquidity" + (h.gtScore !== null ? ", trust score " + h.gtScore.toFixed(0) + "/100" : "") + ". Not financial advice." });
  }
  return b;
}

function buildHeadline(total: number, move: number, pct: number | null, drivers: { symbol: string; usd: number }[], score: number) {
  const dir = Math.abs(move) < 0.01 ? "basically flat" : move > 0 ? "up " + usd(move) : "down " + usd(Math.abs(move));
  const p = pct === null ? "" : " (" + (pct >= 0 ? "+" : "") + pct.toFixed(2) + "%)";
  const d = drivers[0] ? ", mostly because of " + drivers[0].symbol + " (" + (drivers[0].usd >= 0 ? "+" : "-") + usd(Math.abs(drivers[0].usd)).replace("-", "") + ")" : "";
  return "Your wallet is worth " + usd(total) + " and is " + dir + p + " over the last 24h" + d + ". Health score: " + score + "/100.";
}
