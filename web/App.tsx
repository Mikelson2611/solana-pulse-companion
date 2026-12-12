import { useEffect, useMemo, useState, type ReactNode } from "react";

type Tone = "good" | "info" | "warn" | "bad" | "muted";
interface Badge { text: string; tone: Tone; why: string }
interface Holding { address: string; name: string; symbol: string; kind: string; valueUsd: number; share: number; change24hPct: number | null; change24hUsd: number | null; liquidityUsd: number | null; scanned: boolean; gtScore: number | null; badges: Badge[]; image: string | null; balance: number | null; priceUsd: number | null }
interface FeedItem { kind: "news" | "trending"; title: string; url: string; source: string; at: string | null; matches: string[]; detail?: string }
interface Source { label: string; path: string; status: number; ms: number; cached: boolean }
interface Pulse {
  ok: true; address: string; shortAddress: string; fetchedAt: string; totalValue: number; holdingsCount: number; dustCount: number; unscannedTokens: number;
  holdings: Holding[];
  health: { score: number; band: string; deductions: { points: number; reason: string }[]; method: string };
  today: { moveUsd: number; movePct: number | null; drivers: { symbol: string; usd: number; pct: number }[]; headline: string };
  pnl: { realized: number | null; unrealized: number | null; totalTokens: number | null; winners: { symbol: string; realized: number }[]; losers: { symbol: string; realized: number }[]; story: string[] };
  feed: { news: FeedItem[]; trending: FeedItem[]; trendingMatches: number };
  sources: Source[];
}
interface Sample { label: string; note: string; address: string }

const usd = (v: number | null | undefined, signed = false) => {
  if (v === null || v === undefined) return "—";
  const s = Math.abs(v).toLocaleString("en-US", { maximumFractionDigits: Math.abs(v) < 10 ? 2 : 0, minimumFractionDigits: Math.abs(v) < 10 ? 2 : 0 });
  return (v < 0 ? "-" : signed ? "+" : "") + "$" + s;
};
const pct = (v: number | null | undefined) => (v === null || v === undefined ? "—" : (v >= 0 ? "+" : "") + v.toFixed(2) + "%");
const ago = (iso: string | null) => {
  if (!iso) return "";
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  return m < 60 ? m + "m ago" : m < 1440 ? Math.round(m / 60) + "h ago" : Math.round(m / 1440) + "d ago";
};
const toneCls: Record<Tone, string> = {
  good: "bg-emerald-500/10 text-emerald-300 ring-emerald-500/30",
  info: "bg-sky-500/10 text-sky-300 ring-sky-500/30",
  warn: "bg-amber-500/10 text-amber-300 ring-amber-500/30",
  bad: "bg-rose-500/10 text-rose-300 ring-rose-500/30",
  muted: "bg-zinc-500/10 text-zinc-400 ring-zinc-500/30",
};
const scoreColor = (s: number) => (s >= 80 ? "#34d399" : s >= 60 ? "#facc15" : s >= 40 ? "#fb923c" : "#f43f5e");

function Attribution({ className = "" }: { className?: string }) {
  return (
    <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer" className={"inline-flex items-center gap-1.5 rounded-full bg-lime-400/10 px-2.5 py-1 text-[11px] font-semibold text-lime-300 ring-1 ring-lime-400/30 hover:bg-lime-400/20 " + className}>
      <span className="text-sm leading-none">🦎</span> Data by CoinGecko API
    </a>
  );
}

function Card({ title, sub, children, className = "" }: { title?: string; sub?: string; children: ReactNode; className?: string }) {
  return (
    <section className={"fade-in rounded-2xl border border-zinc-800/80 bg-zinc-900/40 p-5 " + className}>
      {title && <h2 className="text-[15px] font-semibold text-zinc-100">{title}</h2>}
      {sub && <p className="mt-0.5 text-xs text-zinc-500">{sub}</p>}
      <div className={title ? "mt-4" : ""}>{children}</div>
    </section>
  );
}

function ScoreRing({ score }: { score: number }) {
  const r = 46, c = 2 * Math.PI * r, col = scoreColor(score);
  return (
    <svg viewBox="0 0 120 120" className="h-32 w-32 shrink-0">
      <circle cx="60" cy="60" r={r} stroke="#27272a" strokeWidth="10" fill="none" />
      <circle cx="60" cy="60" r={r} stroke={col} strokeWidth="10" fill="none" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - score / 100)} transform="rotate(-90 60 60)" style={{ transition: "stroke-dashoffset 1s ease" }} />
      <text x="60" y="58" textAnchor="middle" fill="#fafafa" fontSize="30" fontWeight="700">{score}</text>
      <text x="60" y="78" textAnchor="middle" fill="#71717a" fontSize="11">out of 100</text>
    </svg>
  );
}

export default function App() {
  const [samples, setSamples] = useState<Sample[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [data, setData] = useState<Pulse | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetch("/api/samples").then((r) => r.json()).then(setSamples).catch(() => {});
    const w = new URLSearchParams(location.search).get("w");
    if (w) { setInput(w); scan(w); }
  }, []);

  async function scan(addr: string) {
    const a = addr.trim();
    if (!a) return;
    setLoading(true); setErr(null); setData(null); setCopied(false);
    try {
      const r = await fetch("/api/wallet/" + encodeURIComponent(a));
      const j = await r.json();
      if (!j.ok) setErr(j.error || "No data found."); else { setData(j); history.replaceState(null, "", "?w=" + a); }
    } catch { setErr("Couldn't reach the server."); }
    setLoading(false);
  }

  const snapshot = useMemo(() => {
    if (!data) return "";
    const top = data.holdings.slice(0, 3).map((h) => h.symbol + " " + Math.round(h.share * 100) + "%").join(" · ");
    return [
      "💜 My Solana Pulse (" + data.shortAddress + ")",
      "Health: " + data.health.score + "/100 — " + data.health.band,
      "Value: " + usd(data.totalValue) + " · 24h: " + usd(data.today.moveUsd, true) + " (" + pct(data.today.movePct) + ")",
      "Top: " + top,
      "Locked-in P&L: " + usd(data.pnl.realized, true),
      "Data by CoinGecko API",
    ].join("\n");
  }, [data]);

  async function copySnap() {
    try { await navigator.clipboard.writeText(snapshot + "\n" + location.href); } catch {}
    setCopied(true); setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="min-h-screen bg-[#09090b]">
      <header className="sticky top-0 z-10 border-b border-zinc-800/70 bg-[#09090b]/90 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3">
          <a href="/" className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-xl bg-gradient-to-br from-violet-500 to-emerald-400 text-sm font-black text-zinc-950">P</span>
            <span className="font-semibold text-zinc-100">Solana Pulse <span className="text-zinc-500 font-normal">Companion</span></span>
          </a>
          <Attribution />
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-4 px-4 pb-16 pt-6">
        <div className="fade-in">
          <h1 className="text-2xl font-bold tracking-tight text-zinc-50 sm:text-3xl">Is my Solana wallet okay today?</h1>
          <p className="mt-1.5 text-sm text-zinc-400">Paste any Solana wallet. Get a health check, token safety badges and today's news — in plain English. Read-only: no wallet connection, no signing.</p>
          <form onSubmit={(e) => { e.preventDefault(); scan(input); }} className="mt-4 flex gap-2">
            <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Paste a Solana wallet address…" spellCheck={false}
              className="min-w-0 flex-1 rounded-xl border border-zinc-800 bg-zinc-900/70 px-4 py-3 font-mono text-sm text-zinc-100 outline-none placeholder:font-sans placeholder:text-zinc-600 focus:border-violet-500/70" />
            <button disabled={loading} className="rounded-xl bg-violet-500 px-5 py-3 text-sm font-semibold text-white hover:bg-violet-400 disabled:opacity-60">{loading ? "Checking…" : "Check"}</button>
          </form>
          <div className="mt-3 flex flex-wrap gap-2">
            <span className="self-center text-xs text-zinc-500">Try a real wallet:</span>
            {samples.map((s) => (
              <button key={s.address} onClick={() => { setInput(s.address); scan(s.address); }} title={s.note}
                className="rounded-full border border-zinc-800 bg-zinc-900/60 px-3 py-1.5 text-xs text-zinc-300 hover:border-violet-500/60 hover:text-white">
                {s.label} <span className="font-mono text-zinc-500">{s.address.slice(0, 4)}…</span>
              </button>
            ))}
          </div>
        </div>

        {loading && (
          <Card><div className="flex items-center gap-3 text-sm text-zinc-400"><span className="h-4 w-4 animate-spin rounded-full border-2 border-violet-400 border-t-transparent" />Asking CoinGecko for balances, profit &amp; loss, token safety and news…</div></Card>
        )}
        {err && <Card><p className="text-sm text-rose-300">{err}</p></Card>}

        {data && (
          <>
            <Card>
              <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
                <ScoreRing score={data.health.score} />
                <div className="flex-1 text-center sm:text-left">
                  <div className="text-xs uppercase tracking-wider text-zinc-500">Wallet Health · <span className="font-mono normal-case">{data.shortAddress}</span></div>
                  <div className="mt-1 text-xl font-semibold" style={{ color: scoreColor(data.health.score) }}>{data.health.band}</div>
                  <div className="mt-2 text-3xl font-bold text-zinc-50">{usd(data.totalValue)}</div>
                  <div className={"text-sm font-medium " + (data.today.moveUsd >= 0 ? "text-emerald-400" : "text-rose-400")}>{usd(data.today.moveUsd, true)} ({pct(data.today.movePct)}) last 24h</div>
                  <div className="mt-1 text-xs text-zinc-500">{data.holdingsCount} tokens held · {data.dustCount} worth under $1</div>
                </div>
              </div>
              <div className="mt-5 rounded-xl bg-zinc-950/60 p-4 text-sm leading-relaxed text-zinc-300 ring-1 ring-zinc-800">💬 {data.today.headline}</div>
              <div className="mt-4">
                <div className="text-xs font-medium text-zinc-400">Why this score</div>
                {data.health.deductions.length === 0 ? <p className="mt-1 text-sm text-emerald-300">No deductions — nothing risky found in the scanned holdings.</p> : (
                  <ul className="mt-2 space-y-1.5">
                    {data.health.deductions.map((d, i) => (
                      <li key={i} className="flex gap-2 text-sm text-zinc-300"><span className="w-10 shrink-0 font-mono text-rose-300">−{d.points}</span><span>{d.reason}</span></li>
                    ))}
                  </ul>
                )}
                <p className="mt-3 text-[11px] leading-snug text-zinc-500">Wallet Health Score = custom heuristic (our methodology, not a CoinGecko metric). {data.health.method.replace(/^Custom heuristic \(not a CoinGecko metric\): s/, "S")}</p>
              </div>
            </Card>

            <Card title="What you hold & is it safe?" sub="Biggest holdings, their 24h move, and a plain-English safety check from CoinGecko on-chain token data.">
              <ul className="divide-y divide-zinc-800/70">
                {data.holdings.map((h) => (
                  <li key={h.address} className="py-3">
                    <div className="flex items-center gap-3">
                      {h.image ? <img src={h.image} alt="" className="h-8 w-8 rounded-full bg-zinc-800" /> : <div className="grid h-8 w-8 place-items-center rounded-full bg-zinc-800 text-[10px] font-bold text-zinc-400">{h.symbol.slice(0, 3)}</div>}
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-zinc-100">{h.symbol} <span className="font-normal text-zinc-500">{h.name}</span></div>
                        <div className="text-xs text-zinc-500">{Math.round(h.share * 100)}% of wallet{h.liquidityUsd !== null ? " · liquidity " + usd(h.liquidityUsd) : ""}{h.gtScore !== null ? " · trust " + h.gtScore.toFixed(0) + "/100" : ""}</div>
                      </div>
                      <div className="text-right">
                        <div className="text-sm font-semibold text-zinc-100">{usd(h.valueUsd)}</div>
                        <div className={"text-xs " + ((h.change24hPct ?? 0) >= 0 ? "text-emerald-400" : "text-rose-400")}>{pct(h.change24hPct)}</div>
                      </div>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5 pl-11">
                      {h.badges.map((b, i) => <span key={i} title={b.why} className={"cursor-help rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 " + toneCls[b.tone]}>{b.text}</span>)}
                    </div>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-[11px] text-zinc-500">Hover a badge to see why. Badges come from CoinGecko token info: mint authority, freeze authority, honeypot flag, GeckoTerminal trust score and pool liquidity.</p>
            </Card>

            <Card title="Am I winning or losing?" sub="Profit & loss from CoinGecko's wallet PnL data, explained simply.">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-zinc-950/60 p-3 ring-1 ring-zinc-800"><div className="text-xs text-zinc-500">Locked-in (sold)</div><div className={"text-xl font-bold " + ((data.pnl.realized ?? 0) >= 0 ? "text-emerald-400" : "text-rose-400")}>{usd(data.pnl.realized, true)}</div></div>
                <div className="rounded-xl bg-zinc-950/60 p-3 ring-1 ring-zinc-800"><div className="text-xs text-zinc-500">On paper (still held)</div><div className={"text-xl font-bold " + ((data.pnl.unrealized ?? 0) >= 0 ? "text-emerald-400" : "text-rose-400")}>{usd(data.pnl.unrealized, true)}</div></div>
              </div>
              <ul className="mt-3 space-y-1 text-sm text-zinc-300">{data.pnl.story.map((s, i) => <li key={i}>• {s}</li>)}</ul>
              {(data.pnl.winners.length > 0 || data.pnl.losers.length > 0) && (
                <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
                  <div><div className="mb-1 text-zinc-500">Best trades</div>{data.pnl.winners.map((w) => <div key={w.symbol} className="flex justify-between"><span className="text-zinc-300">{w.symbol}</span><span className="text-emerald-400">{usd(w.realized, true)}</span></div>)}</div>
                  <div><div className="mb-1 text-zinc-500">Worst trades</div>{data.pnl.losers.map((w) => <div key={w.symbol} className="flex justify-between"><span className="text-zinc-300">{w.symbol}</span><span className="text-rose-400">{usd(w.realized, true)}</span></div>)}{data.pnl.losers.length === 0 && <div className="text-zinc-600">None 🎉</div>}</div>
                </div>
              )}
            </Card>

            <Card title="Why did my wallet move today?" sub="Live news about the coins you hold + what's trending on Solana right now.">
              {data.today.drivers.length > 0 && (
                <div className="mb-4 flex flex-wrap gap-2">
                  {data.today.drivers.map((d) => (
                    <span key={d.symbol} className={"rounded-lg px-2.5 py-1 text-xs font-medium ring-1 " + (d.usd >= 0 ? "bg-emerald-500/10 text-emerald-300 ring-emerald-500/30" : "bg-rose-500/10 text-rose-300 ring-rose-500/30")}>{d.symbol}: {usd(d.usd, true)} ({pct(d.pct)})</span>
                  ))}
                </div>
              )}
              <div className="text-xs font-medium text-zinc-400">📰 News about your coins</div>
              <ul className="mt-2 space-y-2">
                {data.feed.news.length === 0 && <li className="text-sm text-zinc-500">No recent news for your holdings.</li>}
                {data.feed.news.map((n) => (
                  <li key={n.url}><a href={n.url} target="_blank" rel="noreferrer" className="block rounded-xl bg-zinc-950/50 p-3 ring-1 ring-zinc-800 hover:ring-violet-500/50">
                    <div className="text-sm text-zinc-200">{n.title}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-zinc-500"><span>{n.source}</span><span>·</span><span>{ago(n.at)}</span>{n.matches.map((m) => <span key={m} className="rounded bg-violet-500/15 px-1.5 py-0.5 text-violet-300">you hold {m}</span>)}</div>
                  </a></li>
                ))}
              </ul>
              <div className="mt-5 text-xs font-medium text-zinc-400">🔥 Trending on Solana {data.feed.trendingMatches > 0 ? "· " + data.feed.trendingMatches + " match your wallet" : "· none of your tokens are trending"}</div>
              <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                {data.feed.trending.map((t) => (
                  <li key={t.url}><a href={t.url} target="_blank" rel="noreferrer" className={"block rounded-xl p-3 ring-1 hover:ring-violet-500/50 " + (t.matches.length ? "bg-violet-500/10 ring-violet-500/40" : "bg-zinc-950/50 ring-zinc-800")}>
                    <div className="text-sm font-medium text-zinc-200">{t.title} {t.matches.length > 0 && <span className="ml-1 rounded bg-violet-500/20 px-1.5 py-0.5 text-[10px] text-violet-200">in your wallet</span>}</div>
                    <div className="mt-0.5 text-[11px] text-zinc-500">{t.detail}</div>
                  </a></li>
                ))}
              </ul>
            </Card>

            <Card title="Share your snapshot" sub="A clean card you can screenshot or copy. Only public on-chain data — no private keys, ever.">
              <div className="mx-auto max-w-md overflow-hidden rounded-2xl bg-gradient-to-br from-zinc-900 via-[#0d0d12] to-violet-950/40 p-5 ring-1 ring-zinc-800">
                <div className="flex items-center justify-between"><span className="text-sm font-semibold text-zinc-100">💜 Solana Pulse</span><Attribution /></div>
                <div className="mt-4 flex items-end justify-between">
                  <div><div className="text-[11px] text-zinc-500 font-mono">{data.shortAddress}</div><div className="text-3xl font-bold text-zinc-50">{usd(data.totalValue)}</div><div className={"text-xs " + (data.today.moveUsd >= 0 ? "text-emerald-400" : "text-rose-400")}>{usd(data.today.moveUsd, true)} ({pct(data.today.movePct)}) 24h</div></div>
                  <div className="text-right"><div className="text-[11px] text-zinc-500">Health</div><div className="text-3xl font-bold" style={{ color: scoreColor(data.health.score) }}>{data.health.score}</div><div className="text-[11px] text-zinc-400">{data.health.band.split(" — ")[0]}</div></div>
                </div>
                <div className="mt-4 flex h-2 overflow-hidden rounded-full bg-zinc-800">{data.holdings.slice(0, 5).map((h, i) => <div key={h.address} style={{ width: h.share * 100 + "%", background: ["#a78bfa", "#34d399", "#38bdf8", "#facc15", "#fb7185"][i] }} />)}</div>
                <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-zinc-400">{data.holdings.slice(0, 5).map((h, i) => <span key={h.address}><span style={{ color: ["#a78bfa", "#34d399", "#38bdf8", "#facc15", "#fb7185"][i] }}>●</span> {h.symbol} {Math.round(h.share * 100)}%</span>)}</div>
                <div className="mt-4 border-t border-zinc-800 pt-3 text-[10px] text-zinc-500">Data by CoinGecko API · {new Date(data.fetchedAt).toLocaleString()}</div>
              </div>
              <div className="mt-4 flex justify-center"><button onClick={copySnap} className="rounded-xl bg-zinc-100 px-4 py-2 text-sm font-semibold text-zinc-900 hover:bg-white">{copied ? "Copied ✓" : "Copy snapshot text + link"}</button></div>
            </Card>

            <Card title="Where every number comes from" sub="Each figure on this page is fetched live from CoinGecko API by our server (the API key never reaches your browser).">
              <ul className="space-y-1 font-mono text-[11px]">
                {data.sources.map((s, i) => (
                  <li key={i} className="flex gap-2 text-zinc-400"><span className={s.status === 200 ? "text-emerald-400" : "text-rose-400"}>{s.status}</span><span className="w-16 shrink-0 text-zinc-600">{s.cached ? "cached" : s.ms + "ms"}</span><span className="truncate">{s.path}</span></li>
                ))}
              </ul>
            </Card>
          </>
        )}

        {!data && !loading && !err && (
          <div className="grid gap-3 pt-2 sm:grid-cols-3">
            {[["🩺", "Health score", "One number, with every deduction explained."], ["🛡️", "Safety badges", "Mintable? Freezable? Hard to sell? We tell you."], ["📰", "Daily pulse", "News + trending matched to what you hold."]].map(([i, t, d]) => (
              <div key={t} className="rounded-2xl border border-zinc-800/80 bg-zinc-900/40 p-4"><div className="text-xl">{i}</div><div className="mt-2 text-sm font-semibold text-zinc-100">{t}</div><div className="mt-1 text-xs text-zinc-500">{d}</div></div>
            ))}
          </div>
        )}
      </main>

      <footer className="border-t border-zinc-800/70 py-6 text-center text-xs text-zinc-500">
        <div className="flex flex-col items-center gap-2"><Attribution /><span>Solana Pulse Companion · read-only · not financial advice · Long Tail Hackathon 2026</span></div>
      </footer>
    </div>
  );
}
