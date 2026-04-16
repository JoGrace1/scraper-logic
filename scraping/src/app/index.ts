import { scrapeOnce, fetchText } from "../scrape.js"; // your existing scrape logic
import { mapToFirestoreEvent } from "../services/eventMapper.js";
import { saveEvent } from "../services/eventRepository.js";

export async function runScraper() {
  console.log("Starting scraping...");

  // 1) Call your existing scraper
  const events = await scrapeOnce(); // scrapeOnce currently returns events array internally

  if (!events || events.length === 0) {
    console.log("No events scraped");
    return;
  }

  console.log(`///Scraped ${events.length} events`);

  // 2) Map each event to Firestore structure
  for (const e of events) {
    const mapped = mapToFirestoreEvent(e);
    await saveEvent(e.id, mapped);
  }

  console.log("Scraping and mapping done");
}

// Self-executing
runScraper().catch(err => {
  console.error("Error in scraping process:", err);
  process.exit(1);
});
