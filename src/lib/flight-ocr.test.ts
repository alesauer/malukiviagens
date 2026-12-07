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

    expect(parseFlightExtractionJson(raw)).toMatchObject({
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

    expect(parseReservationExtractionJson(raw)).toMatchObject({
      title: "Hotel Laghetto Stilo",
      provider: "",
      confirmation_code: "",
      starts_at: "2026-12-10T14:00",
      ends_at: "2026-12-15T12:00",
      address: "Av. Borges de Medeiros, 4000, Gramado - RS",
      cost: "3200",
    });
  });

  it("parses car rental JSON with provider, code, pickup/dropoff, and address", () => {
    const raw = `{
      "title": "SUV Compacto · Jeep Renegade ou similar",
      "provider": "Localiza",
      "confirmation_code": "loc9988",
      "starts_at": "2026-12-10T10:00",
      "ends_at": "2026-12-15T10:00",
      "address": "Aeroporto Salgado Filho, Porto Alegre - RS",
      "cost": "980,00"
    }`;

    expect(parseReservationExtractionJson(raw)).toMatchObject({
      title: "SUV Compacto · Jeep Renegade ou similar",
      provider: "Localiza",
      confirmation_code: "LOC9988",
      starts_at: "2026-12-10T10:00",
      ends_at: "2026-12-15T10:00",
      address: "Aeroporto Salgado Filho, Porto Alegre - RS",
      cost: "980",
    });
  });

  it("parses expense and emergency contact JSON", () => {
    const expRaw = `{"description": "Jantar Cantina", "category": "alimentacao", "amount": "245,90", "paid_by": "Alexandre"}`;
    expect(parseReservationExtractionJson(expRaw)).toMatchObject({
      description: "Jantar Cantina",
      category: "alimentacao",
      amount: "245.9",
      paid_by: "Alexandre",
    });

    const emgRaw = `{"name": "Consulado Brasileiro", "phone": "+1 305 285-6200", "notes": "Atendimento 24h"}`;
    expect(parseReservationExtractionJson(emgRaw)).toMatchObject({
      name: "Consulado Brasileiro",
      phone: "+1 305 285-6200",
      notes: "Atendimento 24h",
    });
  });

  it("returns null for non-JSON responses", () => {
    expect(parseFlightExtractionJson("Não encontrei dados")).toBeNull();
  });
});
