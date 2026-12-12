import "dotenv/config";

/**
 * Tiny server-side CoinGecko client.
 * The API key is read from process.env and only ever used in the outgoing request header.
 * It is never logged, never returned to the browser, and never part of a recorded source path.
 */
const PLAN = (process.env.COINGECKO_PLAN || "pro").toLowerCase() === "demo" ? "demo" : "pro";
const KEY = process.env.COINGECKO_API_KEY || "";
const BASE = PLAN === "pro" ? "https://pro-api.coingecko.com/api/v3" : "https://api.coingecko.com/api/v3";
const HEADER = PLAN === "pro" ? "x-cg-pro-api-key" : "x-cg-demo-api-key";

export const cgStatus = { plan: PLAN, keyConfigured: KEY.length > 0 };

export interface Source { label: string; path: string; status: number; ms: number; cached: boolean; }

const cache = new Map<string, { t: number; body: unknown }>();
const TTL = 45_000;

export class Sources {
  list: Source[] = [];
  async get<T = any>(label: string, path: string): Promise<T | null> {
    const t0 = Date.now();
    const hit = cache.get(path);
    if (hit && Date.now() - hit.t < TTL) {
      this.list.push({ label, path, status: 200, ms: 0, cached: true });
      return hit.body as T;
    }
    if (!KEY) { this.list.push({ label, path, status: 401, ms: 0, cached: false }); return null; }
    let status = 0; let body: unknown = null;
    try {
      const res = await fetch(BASE + path, { headers: { [HEADER]: KEY, accept: "application/json" } });
      status = res.status;
      body = await res.json().catch(() => null);
    } catch { status = 599; }
    this.list.push({ label, path, status, ms: Date.now() - t0, cached: false });
    if (status >= 200 && status < 300) { cache.set(path, { t: Date.now(), body }); return body as T; }
    return null;
  }
}

export const n = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const x = typeof v === "number" ? v : Number(v);
  return Number.isFinite(x) ? x : null;
};
