const ORDER_TAG_RE = /\[ord:(\d+)\]/g;
const REF_TAG_RE = /\[ref:[^\]]+\]/g;
const MAPS_TAG_RE = /\[maps:[^\]]+\]/g;
const SINGLE_ORDER_TAG_RE = /\[ord:(\d+)\]/;

/** Extracts the numeric order from `[ord:N]` in notes, or null if absent. */
export function getActivityOrder(notes: string | null | undefined): number | null {
  if (!notes) return null;
  const match = notes.match(SINGLE_ORDER_TAG_RE);
  return match ? Number(match[1]) : null;
}

/** Extracts a stored Google Maps URL from `[maps:...]` in notes, or empty string if absent. */
export function getActivityMapsUrl(notes: string | null | undefined): string {
  if (!notes) return "";
  const match = notes.match(/\[maps:([^\]]+)\]/);
  return match?.[1]?.trim() || "";
}

/** Removes internal `[ord:N]`, `[ref:...]`, and `[maps:...]` tags from notes for clean UI display. */
export function cleanActivityNotes(notes: string | null | undefined): string {
  if (!notes) return "";
  return notes
    .replace(ORDER_TAG_RE, "")
    .replace(REF_TAG_RE, "")
    .replace(MAPS_TAG_RE, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Returns notes updated with `[ord:order]`, preserving existing user notes, `[ref:...]`, and `[maps:...]`. */
export function withActivityOrder(notes: string | null | undefined, order: number): string {
  const refMatch = notes?.match(/\[ref:[^\]]+\]/)?.[0];
  const mapsMatch = notes?.match(/\[maps:[^\]]+\]/)?.[0];
  const cleaned = cleanActivityNotes(notes);
  return [cleaned, refMatch, mapsMatch, `[ord:${order}]`].filter(Boolean).join(" ");
}

/** Returns notes updated with `[maps:url]` (or without it if empty), preserving user notes and other tags. */
export function withActivityMapsUrl(notes: string | null | undefined, mapsUrl: string): string | null {
  const refMatch = notes?.match(/\[ref:[^\]]+\]/)?.[0];
  const ordMatch = notes?.match(SINGLE_ORDER_TAG_RE)?.[0];
  const cleaned = cleanActivityNotes(notes);
  const cleanUrl = mapsUrl.trim();
  const combined = [cleaned, refMatch, cleanUrl ? `[maps:${cleanUrl}]` : null, ordMatch]
    .filter(Boolean)
    .join(" ");
  return combined || null;
}

/** Sorts a day's activities by explicit `[ord:N]` first, then `time`, then `created_at`. */
export function sortDayActivities<T extends { notes?: string | null; time?: string | null; created_at?: string | null }>(
  items: T[],
): T[] {
  return [...items].sort((a, b) => {
    const ordA = getActivityOrder(a.notes);
    const ordB = getActivityOrder(b.notes);
    if (ordA !== null && ordB !== null && ordA !== ordB) return ordA - ordB;
    if (ordA !== null && ordB === null) return -1;
    if (ordA === null && ordB !== null) return 1;

    const timeCmp = (a.time ?? "99:99").localeCompare(b.time ?? "99:99");
    if (timeCmp !== 0) return timeCmp;

    return (a.created_at ?? "").localeCompare(b.created_at ?? "");
  });
}
