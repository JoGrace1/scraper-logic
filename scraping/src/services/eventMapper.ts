// Responsibility:
// 👉 Convert one data structure into another.

// eventMapper.ts
import type { EventItem } from "../types.js";

export function mapToFirestoreEvent(event: EventItem) {
  return {
    title: event.title,
    dateISO: event.startISO ?? null,
    description: event.description ?? null,
    imageUrl: event.imageUrl ?? null,
    currency: "€",
    priceFrom: extractPrice(event.tags),
    isOnline: false,
    type: "event",
    location: {
      address: null,
      city: "Berlin",
      lat: null,
      lng: null,
      postalcode: null,
    },
    venueName: null,
    sourceUrl: event.url,
    scrapedAt: new Date().toISOString(),
  };
}

function extractPrice(tags?: string[]): number | null {
  if (!tags) return null;
  const match = tags[0]?.match(/(\d+[,.]?\d*)/);
  return match ? Number(match[1].replace(",", ".")) : null;
}

