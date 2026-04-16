import type { EventItem } from "./types.js";

let cache: { events: EventItem[]; updatedAt?: string } = { events: [] };

export function saveEvents(events: EventItem[]) {
  cache.events = events;
  cache.updatedAt = new Date().toISOString();
}

export function getEvents() {
  return cache;
}
