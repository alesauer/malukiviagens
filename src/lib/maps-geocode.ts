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

async function queryNominatim(query: string): Promise<{ lat: string; lon: string; display_name?: string } | null> {
  const res = await fetch(
    `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=1`,
    {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(6000),
    },
  );
  if (!res.ok) return null;
  const items = (await res.json()) as Array<{ lat?: string; lon?: string; display_name?: string }>;
  const first = items?.[0];
  if (!first?.lat || !first?.lon) return null;
  return { lat: first.lat, lon: first.lon, ...(first.display_name ? { displayName: first.display_name, display_name: first.display_name } : {}) };
}

/**
 * Resolves an address via OpenStreetMap Nominatim (free, no key required) to generate
 * a coordinate-pinned Google Maps link, falling back to a text search URL if unavailable.
 */
export async function geocodeToGoogleMapsUrl(
  address: string,
  destinationHint?: string | null,
): Promise<GeocodeResult> {
  const cleanAddress = address.trim();
  if (!cleanAddress) return { url: "", exact: false };

  const cleanHint = destinationHint?.trim();
  const hasHint =
    Boolean(cleanHint) && !cleanAddress.toLowerCase().includes(cleanHint!.toLowerCase());
  const primaryQuery = hasHint ? `${cleanAddress}, ${cleanHint}` : cleanAddress;

  try {
    let hit = await queryNominatim(primaryQuery);
    if (!hit && hasHint) {
      hit = await queryNominatim(cleanAddress);
    }
    if (hit) {
      return {
        url: buildGoogleMapsSearchUrl(`${hit.lat},${hit.lon}`),
        exact: true,
        ...(hit.display_name ? { displayName: hit.display_name } : {}),
      };
    }
  } catch {
    // Fallback below when offline or rate-limited
  }

  return {
    url: buildGoogleMapsSearchUrl(cleanAddress),
    exact: false,
  };
}
