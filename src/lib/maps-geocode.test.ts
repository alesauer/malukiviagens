import { afterEach, describe, expect, it, vi } from "vitest";
import { buildGoogleMapsSearchUrl, geocodeToGoogleMapsUrl } from "./maps-geocode";

describe("maps-geocode", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("builds Google Maps URLs for coordinates and text", () => {
    expect(buildGoogleMapsSearchUrl("")).toBe("");
    expect(buildGoogleMapsSearchUrl("-29.3746,-50.8764")).toBe(
      "https://www.google.com/maps/search/?api=1&query=-29.3746%2C-50.8764",
    );
  });

  it("uses Nominatim coordinates when available", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [{ lat: "-29.3746", lon: "-50.8764", display_name: "Gramado, RS" }],
      }),
    );

    const res = await geocodeToGoogleMapsUrl("Av. Borges de Medeiros, 4000", "Gramado");
    expect(res).toEqual({
      url: "https://www.google.com/maps/search/?api=1&query=-29.3746%2C-50.8764",
      exact: true,
      displayName: "Gramado, RS",
    });
  });

  it("falls back to text search URL when Nominatim fails or returns empty", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [],
      }),
    );

    const res = await geocodeToGoogleMapsUrl("Rua das Flores, 123");
    expect(res).toEqual({
      url: "https://www.google.com/maps/search/?api=1&query=Rua%20das%20Flores%2C%20123",
      exact: false,
    });
  });
});
