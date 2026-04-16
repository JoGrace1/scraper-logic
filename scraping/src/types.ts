export type EventItem = {
  id: string;            // stable hash of title+date or a link
  title: string;
  startISO?: string | null;     // parsed ISO if available
  endISO?: string | null;
  dateText?: string | null;     // raw date line as fallback
  timeText?: string | null;     // raw time line as fallback
  location?: string | null;
  url?: string;
  description?: string | null;
  imageUrl?: string | null;
  tags?: string[] | null;
  source: {
    pageUrl: string;
    fetchedAt: string;   // ISO
    rendered: "server" | "client";
  };
};
