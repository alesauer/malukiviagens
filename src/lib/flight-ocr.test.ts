import { describe, expect, it } from "vitest";
import { parseFlightExtractionJson, parseReservationExtractionJson } from "./flight-ocr";

describe("flight-ocr", () => {
  it("parses flight JSON wrapped in markdown and normalizes fields", () => {
    const raw = `\`\`\`json
    {
      "title": "São Paulo (GRU) → Recife (REC) · LA 3456",
      "provider": "LATAM",
      "confirmation_code": "xyz987",
      "starts_at": "2026-12-10T08:15:00",
      "ends_at": "2026-12-20T19:40",
      "cost": "1.450,50"
    }
    \`\`\``;

    expect(parseFlightExtractionJson(raw)).toEqual({
      title: "São Paulo (GRU) → Recife (REC) · LA 3456",
      provider: "LATAM",
      confirmation_code: "XYZ987",
      starts_at: "2026-12-10T08:15",
      ends_at: "2026-12-20T19:40",
      address: "",
      cost: "1450.5",
    });
  });

  it("parses accommodation JSON with check-in, check-out, and address", () => {
    const raw = `{
      "title": "Hotel Laghetto Stilo",
      "starts_at": "2026-12-10T14:00",
      "ends_at": "2026-12-15T12:00",
      "address": "Av. Borges de Medeiros, 4000, Gramado - RS",
      "cost": 3200
    }`;

    expect(parseReservationExtractionJson(raw)).toEqual({
      title: "Hotel Laghetto Stilo",
      provider: "",
      confirmation_code: "",
      starts_at: "2026-12-10T14:00",
      ends_at: "2026-12-15T12:00",
      address: "Av. Borges de Medeiros, 4000, Gramado - RS",
      cost: "3200",
    });
  });

  it("returns null for non-JSON responses", () => {
    expect(parseFlightExtractionJson("Não encontrei dados")).toBeNull();
  });
});
