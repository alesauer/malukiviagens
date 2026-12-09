import { describe, expect, it } from "vitest";
import { buildGoogleMapsSearchUrl, geocodeToGoogleMapsUrl } from "./maps-geocode";

describe("maps-geocode", () => {
  it("builds Google Maps URLs for coordinates and text", () => {
    expect(buildGoogleMapsSearchUrl("")).toBe("");
    expect(buildGoogleMapsSearchUrl("-29.3746,-50.8764")).toBe(
      "https://www.google.com/maps/search/?api=1&query=-29.3746%2C-50.8764",
    );
  });

  it("preserves full street number and appends destination when absent", async () => {
    const res = await geocodeToGoogleMapsUrl("Restaurante Cara de Mau", "Gramado");
    expect(res).toEqual({
      url: "https://www.google.com/maps/search/?api=1&query=Restaurante%20Cara%20de%20Mau%2C%20Gramado",
      exact: true,
      displayName: "Restaurante Cara de Mau, Gramado",
    });
  });

  it("does not duplicate destination when already present in the address", async () => {
    const res = await geocodeToGoogleMapsUrl("Av. das Hortênsias 3400, Centro - Gramado", "Gramado");
    expect(res).toEqual({
      url: "https://www.google.com/maps/search/?api=1&query=Av.%20das%20Hort%C3%AAnsias%203400%2C%20Centro%20-%20Gramado",
      exact: true,
      displayName: "Av. das Hortênsias 3400, Centro - Gramado",
    });
  });

  it("keeps raw coordinates intact without appending destination", async () => {
    const res = await geocodeToGoogleMapsUrl("-29.3746, -50.8764", "Gramado");
    expect(res).toEqual({
      url: "https://www.google.com/maps/search/?api=1&query=-29.3746%2C%20-50.8764",
      exact: true,
      displayName: "-29.3746, -50.8764",
    });
  });
});
