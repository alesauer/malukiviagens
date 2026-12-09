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

  it("uses Nominatim coordinates when bounded to destination and display_name matches", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => [
          {
            lat: "-29.378",
            lon: "-50.874",
            boundingbox: ["-29.45", "-29.30", "-50.95", "-50.80"],
            display_name: "Gramado, RS, Brasil",
          },
        ],
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => [
          {
            lat: "-29.3746",
            lon: "-50.8764",
            display_name: "Avenida Borges de Medeiros, Gramado, RS, Brasil",
          },
        ],
      });
    vi.stubGlobal("fetch", fetchMock);

    const res = await geocodeToGoogleMapsUrl("Av. Borges de Medeiros, 4000", "Gramado");
    expect(res).toEqual({
      url: "https://www.google.com/maps/search/?api=1&query=-29.3746%2C-50.8764",
      exact: true,
      displayName: "Avenida Borges de Medeiros, Gramado, RS, Brasil",
    });
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain("bounded=1");
  });

  it("rejects mismatched destination coordinates and falls back to Google Maps text search with destination", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => [
          {
            boundingbox: ["-29.45", "-29.30", "-50.95", "-50.80"],
            display_name: "Gramado, RS, Brasil",
          },
        ],
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => [
          {
            lat: "40.7128",
            lon: "-74.0060",
            display_name: "Wrong City, New York, USA",
          },
        ],
      });
    vi.stubGlobal("fetch", fetchMock);

    const res = await geocodeToGoogleMapsUrl("Restaurante Cara de Mau", "Gramado");
    expect(res).toEqual({
      url: "https://www.google.com/maps/search/?api=1&query=Restaurante%20Cara%20de%20Mau%2C%20Gramado",
      exact: false,
    });
  });

  it("falls back to text search URL when Nominatim returns empty", async () => {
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
