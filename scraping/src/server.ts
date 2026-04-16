import "dotenv/config";
import express from "express";
import { getEvents, saveEvents } from "./store.js";
import { scrapeOnce } from "./scrape.js";
import { runScraper } from "./app/index.js";

const app = express();
const PORT = Number(process.env.PORT || 3030);

// Basic CORS for local dev
app.use((_req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  next();
});

app.get("/health", (_req, res) => res.json({ ok: true }));

app.post("/scrape", async (_req, res) => {
  try {
    await runScraper();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: "Scrape failed" });
  }
});

app.get("/", (_req, res) => {
  res.type("text/plain").send(
    "Family Center Scraper API\n\nAvailable endpoints:\n  GET /events\n  GET /health\n  POST /scrape\n"
  );
});

// Get cached events
app.get("/events", (req, res) => {
  console.log(`[BE] GET /events from ${req.ip || req.headers["x-forwarded-for"] || "unknown"}`);
  res.json(getEvents());
});

// Initial scrape on boot, then every 6 hours
// needs to be there so that the FE can access the data like get.(/events)
const port = Number(process.env.PORT) || PORT;
app.listen(port, "0.0.0.0", async () => {
  console.log(`API listening on http://0.0.0.0:${port}`);
  try { await runScraper(); } catch (e) { console.warn("Initial scrape failed:", e); }
  setInterval(() => runScraper().catch(console.error), 6 * 60 * 60 * 1000);
});
