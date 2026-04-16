import * as cheerio from "cheerio";
import crypto from "node:crypto";
import { chromium } from "playwright";
import type { EventItem } from "./types.js";

// create a short stable hash for each event
const ID = (s: string) => crypto.createHash("sha1").update(s).digest("hex").slice(0, 12);
// clean up whitespace
const clean = (s?: string) => (s ?? "").replace(/\s+/g, " ").trim();

function parseTimestampToISO(ts?: string): { startISO?: string } {
  if (!ts) return {};
  const n = Number(ts);
  if (!Number.isFinite(n)) return {};
  // wcs_timestamp is seconds since epoch (UTC)
  try {
    const d = new Date(n * 1000);
    return { startISO: d.toISOString() };
  } catch {
    return {};
  }
}
// scrape.ts
async function fetchRendered(url: string) {
  const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ userAgent: UA });

  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });

  // Try several selectors/strategies for the consent banner
  const consentCandidates = [
    'text=Akzeptieren',                       // common text button
    'button:has-text("Akzeptieren")',
    '[aria-label="Akzeptieren"]',
    '#cmplz-accept',                          // Complianz plugin id (often used)
    '.cc-allow',                              // CookieConsent classes
  ];
  for (const sel of consentCandidates) {
    const el = page.locator(sel).first();
    try {
      if (await el.isVisible({ timeout: 1000 })) {
        await el.click({ timeout: 1000 }).catch(() => {});
        break;
      }
    } catch {}
  }

  // Now wait for the weekly class schedule to render (best-effort)
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForSelector(".wcs-class__title", { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(800); // give scripts a moment
  await page.evaluate(async () => {
  // @ts-ignore: browser context, document is available
  let y = 0;
  // @ts-ignore
   while (y < document.body.scrollHeight) {
    y += 900;
    // @ts-ignore
    window.scrollTo(0, y);
    await new Promise(r => setTimeout(r, 120));
   }
  });
await page.waitForSelector('.wcs-class__title, a[href*="/class/"]', { timeout: 5000 }).catch(()=>{});
  const html = await page.content();
  await browser.close();
  return html;
}
/**
 * Extracts event “cards” from the calendar page that use the Weekly Class Schedule markup.
 * Looks for:
 *   - time:   time.wcs-class__time
 *   - title:  .wcs-class__title
 *   - link:   closest anchor with href="/class/...?...wcs_timestamp=..."
 */// EventItem[] is what is returned
export function parseCalendarWCS(html: string, baseUrl: string, pageUrl: string): EventItem[] {
  const $ = cheerio.load(html);
  const out: EventItem[] = [];

  $(".wcs-class").each((_, el) => {
    const $block = $(el);

    const title = clean($block.find(".wcs-class__title").first().text());
    function safeISOFromAttr(attr?: string): string | undefined {
  if (!attr) return undefined;
  const timestamp = Date.parse(attr);
  if (Number.isNaN(timestamp)) return undefined;
  return new Date(timestamp).toISOString();
}
    if (!title) return;

    const $time = $block.find("time.wcs-class__time").first();
    const timeText = clean($time.text()) || undefined;

    const datetimeAttr = $time.attr("datetime") || "";
    const startISO = safeISOFromAttr(datetimeAttr);  // ✅ safe now

    // try to locate a related /class/ link (optional)
    let href =
      $block.find('a[href*="/class/"]').first().attr("href") ||
      $block.closest(".wcs-day, .wp-block-group, article, li").find('a[href*="/class/"]').first().attr("href") ||
      "";

    const url = href ? (href.startsWith("http") ? href : new URL(href, baseUrl).href) : undefined;

    // (optional) if there's a wcs_timestamp in the URL, prefer it for startISO
    let startISOFromTs: string | undefined;
    if (url) {
      const u = new URL(url);
      const ts = u.searchParams.get("wcs_timestamp") ?? undefined;
      if (ts && Number.isFinite(Number(ts))) {
        startISOFromTs = new Date(Number(ts) * 1000).toISOString();
      }
    }

    const idSeed = url || [title, startISO || "", timeText || ""].join("|");
    const id = crypto.createHash("sha1").update(idSeed).digest("hex").slice(0, 12);

    out.push({
      id,
      title,
      startISO: startISOFromTs || startISO, // prefer timestamp if present
      timeText,
      url,
      source: { pageUrl, fetchedAt: new Date().toISOString(), rendered: "server" },
    });
  });

  const seen = new Set<string>();
  return out.filter(e => (seen.has(e.id) ? false : (seen.add(e.id), true))) ?? [];
}
/**
 * Parse a single /class/... event detail page:
 *  - title:    h1.entry-title (fallback h1)
 *  - image:    first image inside .entry-content
 *  - price:    look for "€" or "EUR" text in content
 *  - description: first paragraph in .entry-content
 *  - time:     try to find a time range again if present
 */
export function parseEventDetail(html: string, pageUrl: string): EventItem | null {
  const $ = cheerio.load(html);
  const title = clean($("h1.entry-title").first().text()) || clean($("h1").first().text());
  if (!title) return null;

  const $content = $(".entry-content, main, #content, .wp-block-group").first();
  const img = $content.find("img").first().attr("src") || undefined;
  const firstP = clean($content.find("p").first().text());
  const fullText = clean($content.text());

  // try to find a time range like "09:00 - 10:00" or "09:00 – 10:00"
  const timeMatch = fullText.match(/\b\d{1,2}[:.]\d{2}\b\s*[–-]\s*\b\d{1,2}[:.]\d{2}\b/);
  const timeText = timeMatch ? timeMatch[0] : undefined;

  // naive price extraction
  const priceMatch = fullText.match(/(\d+[,.]?\d*)\s*(€|EUR)/i);
  const price = priceMatch ? `${priceMatch[1]} ${priceMatch[2]}` : undefined;

  return {
    id: ID(pageUrl),
    title,
    timeText,
    description: firstP || undefined,
    imageUrl: img,
    url: pageUrl,
    // leave startISO/endISO empty here; we already captured from wcs_timestamp on the list page
    source: { pageUrl, fetchedAt: new Date().toISOString(), rendered: "server" },
    tags: price ? [price] : undefined,
  };
}
