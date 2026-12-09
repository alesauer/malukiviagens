/** Builds a Google Maps search URL for either coordinates ("lat,lon") or a text query. */
export function buildGoogleMapsSearchUrl(query: string): string {
  const clean = query.trim();
  if (!clean) return "";
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(clean)}`;
}

export type GeocodeResult = {
  url: string;
  exact: boolean;
  displayName?: string;
};

interface NominatimItem {
  lat?: string;
  lon?: string;
  display_name?: string;
  boundingbox?: [string, string, string, string]; // [south, north, west, east]
  class?: string;
  type?: string;
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function matchesDestinationHint(displayName: string | undefined, hint: string | undefined): boolean {
  if (!hint) return true;
  if (!displayName) return false;
  const hay = normalizeText(displayName);
  const tokens = normalizeText(hint)
    .split(/[,/\-—]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3);
  if (tokens.length === 0) return true;
  return tokens.some((token) => hay.includes(token));
}

async function queryNominatimList(
  query: string,
  viewbox?: string,
  limit = 3,
): Promise<NominatimItem[]> {
  const params = new URLSearchParams({
    q: query,
    format: "json",
    limit: String(limit),
  });
  if (viewbox) {
    params.set("viewbox", viewbox);
    params.set("bounded", "1");
  }
  const res = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) return [];
  const items = (await res.json()) as NominatimItem[];
  return Array.isArray(items) ? items : [];
}

/**
 * Resolves an address via OpenStreetMap Nominatim constrained to the trip destination
 * (via viewbox + destination validation). When no reliable local coordinate match exists,
 * safely falls back to a Google Maps text search including the destination.
 */
export async function geocodeToGoogleMapsUrl(
  address: string,
  destinationHint?: string | null,
): Promise<GeocodeResult> {
  const cleanAddress = address.trim();
  if (!cleanAddress) return { url: "", exact: false };

  const cleanHint = destinationHint?.trim() || "";
  const hasHint =
    Boolean(cleanHint) && !normalizeText(cleanAddress).includes(normalizeText(cleanHint));
  const primaryQuery = hasHint ? `${cleanAddress}, ${cleanHint}` : cleanAddress;

  try {
    let viewbox: string | undefined;
    if (cleanHint) {
      const cityHits = await queryNominatimList(cleanHint, undefined, 1);
      const bb = cityHits[0]?.boundingbox;
      if (bb && bb.length === 4) {
        // Nominatim viewbox expects: left(west),top(north),right(east),bottom(south)
        viewbox = `${bb[2]},${bb[1]},${bb[3]},${bb[0]}`;
      }
    }

    const candidates = viewbox
      ? await queryNominatimList(cleanAddress, viewbox, 3)
      : await queryNominatimList(primaryQuery, undefined, 3);

    const validHit = candidates.find(
      (item) =>
        Boolean(item.lat && item.lon) &&
        (!cleanHint || matchesDestinationHint(item.display_name, cleanHint)),
    );

    if (validHit?.lat && validHit?.lon) {
      return {
        url: buildGoogleMapsSearchUrl(`${validHit.lat},${validHit.lon}`),
        exact: true,
        ...(validHit.display_name ? { displayName: validHit.display_name } : {}),
      };
    }
  } catch {
    // Fallback below when offline or rate-limited
  }

  return {
    url: buildGoogleMapsSearchUrl(primaryQuery),
    exact: false,
  };
}
