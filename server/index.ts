import "dotenv/config";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
import { cgStatus } from "./coingecko.js";
import { walletPulse, isSolanaAddress, SAMPLE_WALLETS } from "./pulse.js";

const app = express();
app.disable("x-powered-by");

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, coingecko: cgStatus });
});

app.get("/api/samples", (_req, res) => res.json(SAMPLE_WALLETS));

app.get("/api/wallet/:address", async (req, res) => {
  const address = String(req.params.address || "").trim();
  if (!isSolanaAddress(address)) return res.status(400).json({ ok: false, error: "That doesn't look like a Solana wallet address (32–44 base58 characters)." });
  try {
    const out = await walletPulse(address);
    res.status(out.ok ? 200 : 404).json(out);
  } catch (e) {
    res.status(500).json({ ok: false, error: "Something went wrong while asking CoinGecko. Please try again." });
  }
});

const here = path.dirname(fileURLToPath(import.meta.url));
const web = path.resolve(here, "../web");
if (existsSync(web)) {
  app.use(express.static(web));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(web, "index.html")));
}

const port = Number(process.env.PORT || 8788);
app.listen(port, () => {
  console.log("Solana Pulse Companion on http://localhost:" + port + " (CoinGecko plan: " + cgStatus.plan + ", key configured: " + cgStatus.keyConfigured + ")");
});
