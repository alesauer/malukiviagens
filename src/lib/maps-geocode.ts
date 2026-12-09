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

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

/**
 * Generates a Google Maps link using the full address (plus trip destination when absent)
 * so Google Maps itself resolves exact street numbers and venues accurately.
 */
export async function geocodeToGoogleMapsUrl(
  address: string,
  destinationHint?: string | null,
): Promise<GeocodeResult> {
  const cleanAddress = address.trim();
  if (!cleanAddress) return { url: "", exact: false };

  const cleanHint = destinationHint?.trim() || "";
  const isRawCoords = /^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/.test(cleanAddress);
  const hasHint =
    !isRawCoords &&
    Boolean(cleanHint) &&
    !normalizeText(cleanAddress).includes(normalizeText(cleanHint));

  const fullQuery = hasHint ? `${cleanAddress}, ${cleanHint}` : cleanAddress;

  return {
    url: buildGoogleMapsSearchUrl(fullQuery),
    exact: true,
    displayName: fullQuery,
  };
}
