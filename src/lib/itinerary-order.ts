const ORDER_TAG_RE = /\[ord:(\d+)\]/g;
const REF_TAG_RE = /\[ref:[^\]]+\]/g;
const MAPS_TAG_RE = /\[maps:[^\]]+\]/g;
const DOC_TAG_RE = /\[doc:[^\]]+\]/g;
const SITE_TAG_RE = /\[site:[^\]]+\]/g;
const SINGLE_ORDER_TAG_RE = /\[ord:(\d+)\]/;

/** Normalizes an external page/site URL, adding https:// when missing and blocking unsafe protocols. */
export function normalizeExternalUrl(raw: string | null | undefined): string {
  const trimmed = (raw || "").trim();
  if (!trimmed) return "";
  if (/^(javascript|data|vbscript):/i.test(trimmed)) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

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

/** Extracts linked document IDs from `[doc:...]` tags in notes. */
export function getActivityDocIds(notes: string | null | undefined): string[] {
  if (!notes) return [];
  const matches = [...notes.matchAll(/\[doc:([^\]]+)\]/g)];
  return Array.from(new Set(matches.map((m) => m[1]!.trim()).filter(Boolean)));
}

/** Extracts a stored page/site URL from `[site:...]` in notes, or empty string if absent. */
export function getActivitySiteUrl(notes: string | null | undefined): string {
  if (!notes) return "";
  const match = notes.match(/\[site:([^\]]+)\]/);
  return match?.[1]?.trim() || "";
}

/** Removes internal `[ord:N]`, `[ref:...]`, `[maps:...]`, `[doc:...]`, and `[site:...]` tags from notes for clean UI display. */
export function cleanActivityNotes(notes: string | null | undefined): string {
  if (!notes) return "";
  return notes
    .replace(ORDER_TAG_RE, "")
    .replace(REF_TAG_RE, "")
    .replace(MAPS_TAG_RE, "")
    .replace(DOC_TAG_RE, "")
    .replace(SITE_TAG_RE, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function collectPreservedTags(
  notes: string | null | undefined,
  omit?: { ord?: boolean; maps?: boolean; docs?: boolean; site?: boolean },
) {
  if (!notes) return [];
  const tags: string[] = [];
  const refMatch = notes.match(/\[ref:[^\]]+\]/)?.[0];
  if (refMatch) tags.push(refMatch);
  if (!omit?.maps) {
    const mapsMatch = notes.match(/\[maps:[^\]]+\]/)?.[0];
    if (mapsMatch) tags.push(mapsMatch);
  }
  if (!omit?.site) {
    const siteMatch = notes.match(/\[site:[^\]]+\]/)?.[0];
    if (siteMatch) tags.push(siteMatch);
  }
  if (!omit?.docs) {
    const docMatches = notes.match(DOC_TAG_RE) ?? [];
    tags.push(...docMatches);
  }
  if (!omit?.ord) {
    const ordMatch = notes.match(SINGLE_ORDER_TAG_RE)?.[0];
    if (ordMatch) tags.push(ordMatch);
  }
  return tags;
}

/** Returns notes updated with `[ord:order]`, preserving existing user notes and internal tags. */
export function withActivityOrder(notes: string | null | undefined, order: number): string {
  const cleaned = cleanActivityNotes(notes);
  return [cleaned, ...collectPreservedTags(notes, { ord: true }), `[ord:${order}]`].filter(Boolean).join(" ");
}

/** Returns notes updated with `[maps:url]` (or without it if empty), preserving user notes and other tags. */
export function withActivityMapsUrl(notes: string | null | undefined, mapsUrl: string): string | null {
  const cleaned = cleanActivityNotes(notes);
  const cleanUrl = mapsUrl.trim();
  const combined = [
    cleaned,
    ...collectPreservedTags(notes, { maps: true }),
    cleanUrl ? `[maps:${cleanUrl}]` : null,
  ]
    .filter(Boolean)
    .join(" ");
  return combined || null;
}

/** Returns notes updated with `[site:url]` (or without it if empty), preserving user notes and other tags. */
export function withActivitySiteUrl(notes: string | null | undefined, siteUrl: string): string | null {
  const cleaned = cleanActivityNotes(notes);
  const cleanUrl = normalizeExternalUrl(siteUrl);
  const combined = [
    cleaned,
    ...collectPreservedTags(notes, { site: true }),
    cleanUrl ? `[site:${cleanUrl}]` : null,
  ]
    .filter(Boolean)
    .join(" ");
  return combined || null;
}

/** Appends `[doc:id]` tags to notes, preserving user notes and other internal tags. */
export function withActivityDocIds(notes: string | null | undefined, docIds: string[]): string | null {
  const cleaned = cleanActivityNotes(notes);
  const existing = getActivityDocIds(notes);
  const merged = Array.from(new Set([...existing, ...docIds.map((id) => id.trim()).filter(Boolean)]));
  const combined = [
    cleaned,
    ...collectPreservedTags(notes, { docs: true }),
    ...merged.map((id) => `[doc:${id}]`),
  ]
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
