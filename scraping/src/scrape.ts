import "dotenv/config";
import got from "got";
import { chromium } from "playwright";
import { saveEvents } from "./store.js";
//import { saveEvent } from "../services/eventRepository.js";
import { parseCalendarWCS, parseEventDetail } from "./parse.js";
import { EventItem } from "../src/types.js"

const BASE = process.env.BASE_URL!;
const CALENDAR_PATH = process.env.CALENDAR_PATH!;
const UA = process.env.USER_AGENT || "ItTakesAVillageBot/1.0 (+contact@example.com)";

export async function fetchText(url: string) {
  return got(url, {
    headers: { "User-Agent": UA, "Accept-Language": "de-DE,de;q=0.9,en;q=0.8" },
    http2: true,
    timeout: { request: 20000 }
  }).text();
}

async function fetchRendered(url: string) {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ userAgent: UA });
  await page.goto(url, { waitUntil: "networkidle", timeout: 45000 });
  const html = await page.content();
  await browser.close();
  return html;
}

export async function scrapeOnce(): Promise<EventItem[]> {
  const listUrl = `${BASE}${CALENDAR_PATH}`;

  // 1) Try static HTML
  // CATHTML hes the whole evet side as html
  let calHtml = await fetchText(listUrl);
  // Right after calHtml is set
  // hasWcs checks if the html contains the wcs-class__title class - returns true/false
  // classLinkCount counts the number of occurrences of href="/class/ in the html - returns a number
const hasWcs = /wcs-class__title/.test(calHtml);
const classLinkCount = (calHtml.match(/href="[^"]*\/class\//g) || []).length;

console.warn(`DEBUG: hasWcs=${hasWcs}, classLinkCount=${classLinkCount}, htmlLen=${calHtml.length}`);
  let events = parseCalendarWCS(calHtml, BASE, listUrl);

  // 2) If none found, try rendered HTML (cookie banners / JS)
  if (events.length === 0) {
    calHtml = await fetchRendered(listUrl);
    events = parseCalendarWCS(calHtml, BASE, listUrl);
  }

  // If still nothing, save empty (and log)
  if (events.length === 0) {
    saveEvents([]);
    console.log(`Scraped 0 events from ${listUrl} (no WCS matches)`);
    return [];
  }

  // 3) Enrich each event by visiting its /class/... page (description, image, price)
  const enriched = [];
  for (const e of events) {
    if (!e.url) { enriched.push(e); continue; }
    try {
      let html = "";
      try { html = await fetchText(e.url); }
      catch { html = await fetchRendered(e.url); }

      const detail = parseEventDetail(html, e.url);
      if (detail) {
        enriched.push({ ...e, ...detail, id: e.id }); // keep stable id from list
      } else {
        enriched.push(e);
      }
    } catch (err) {
      console.warn("Failed to enrich", e.url, err);
      enriched.push(e);
    }
  }

  saveEvents(enriched);
  console.log(`Scraped ${enriched.length} events from ${listUrl}`);

  return enriched;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  scrapeOnce().catch(err => {
    console.error(err);
    process.exit(1);
  });
}
