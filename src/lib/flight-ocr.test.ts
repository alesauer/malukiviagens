import { describe, expect, it } from "vitest";
import { parseFlightExtractionJson } from "./flight-ocr";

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
      cost: "1450.5",
    });
  });

  it("returns null for non-JSON responses", () => {
    expect(parseFlightExtractionJson("Não encontrei dados")).toBeNull();
  });
});
