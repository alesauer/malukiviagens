import { describe, expect, it } from "vitest";
import {
  buildDayByDayItinerary,
  buildPdfFileName,
  extractAccessLink,
  partitionReservationsForPdf,
  sanitizePdfText,
} from "./trip-pdf";
import type { Row } from "./trip-data";

describe("trip-pdf helpers", () => {
  it("sanitizes emojis, internal tags ([ord:N], [ref:...], [site:...], [maps:...], [doc:...]), and normalizes dashes/arrows", () => {
    expect(sanitizePdfText("🇫🇷 Viagem para Paris → Londres — 2026")).toBe(
      "Viagem para Paris -> Londres - 2026"
    );
    expect(
      sanitizePdfText(
        "Sequencia de massas [ord:2] [ref:30490944-5c8c-4be5-a6e8-edf2f8a07378] [site:https://bit.ly/49IDDbz] [maps:https://maps.app.goo.gl/abc] [doc:doc-1] [sem-roteiro]"
      )
    ).toBe("Sequencia de massas");
    expect(buildPdfFileName("🇧🇷 Férias em Florianópolis 2026")).toBe(
      "roteiro-ferias-em-florianopolis-2026.pdf"
    );
  });

  it("extracts clickable access links from maps_url, [site:...], [maps:...], and raw URLs", () => {
    expect(extractAccessLink("https://maps.google.com/?q=Gramado", null)).toEqual({
      url: "https://maps.google.com/?q=Gramado",
      label: "Abrir mapa",
    });
    expect(
      extractAccessLink(null, "Sequencia [ord:1] [ref:abc] [site:https://bit.ly/49IDDbz]")
    ).toEqual({
      url: "https://bit.ly/49IDDbz",
      label: "bit.ly/49IDDbz",
    });
    expect(
      extractAccessLink(null, "Local [maps:https://maps.app.goo.gl/xyz] [ord:2]")
    ).toEqual({
      url: "https://maps.app.goo.gl/xyz",
      label: "Abrir mapa",
    });
    expect(extractAccessLink(null, "Site [site:restaurantepasto.com.br]")).toEqual({
      url: "https://restaurantepasto.com.br",
      label: "Abrir link",
    });
    expect(extractAccessLink(null, "Sem links aqui")).toBeNull();
  });

  it("organizes reservations and activities chronologically by day and separates undated items", () => {
    const activities = [
      {
        id: "a1",
        trip_id: "t1",
        family_id: "f1",
        title: "Jantar no Centro",
        date: "2026-07-10",
        time: "20:00:00",
        location: "Rua Coberta",
        estimated_cost: 200,
        notes: "Reserva às 20h [site:https://bit.ly/jantar]",
        done: true,
        created_at: "",
      },
      {
        id: "a2",
        trip_id: "t1",
        family_id: "f1",
        title: "Café Colonial",
        date: "2026-07-10",
        time: "15:00:00",
        location: "Gramado",
        estimated_cost: 120,
        notes: null,
        done: false,
        created_at: "",
      },
      {
        id: "a3",
        trip_id: "t1",
        family_id: "f1",
        title: "Lago Negro (se der tempo)",
        date: null,
        time: null,
        location: null,
        estimated_cost: 0,
        notes: null,
        done: false,
        created_at: "",
      },
    ] as Row<"activities">[];

    const reservations = [
      {
        id: "r1",
        trip_id: "t1",
        family_id: "f1",
        kind: "voo",
        title: "Voo GRU -> POA",
        provider: "LATAM",
        confirmation_code: "ABC123",
        starts_at: "2026-07-10T09:30:00",
        ends_at: "2026-07-10T11:10:00",
        cost: 1500,
        paid: true,
        address: "Aeroporto GRU",
        maps_url: "https://maps.google.com/?q=GRU",
        notes: null,
        attachments: [],
        created_at: "",
      },
      {
        id: "r2",
        trip_id: "t1",
        family_id: "f1",
        kind: "seguro",
        title: "Seguro Família",
        provider: "Assist Card",
        confirmation_code: "POL99",
        starts_at: "2026-07-10T00:00:00",
        ends_at: "2026-07-12T23:59:00",
        cost: 300,
        paid: true,
        address: null,
        maps_url: null,
        notes: null,
        attachments: [],
        created_at: "",
      },
    ] as unknown as Row<"reservations">[];

    const res = buildDayByDayItinerary({
      startDate: "2026-07-10",
      endDate: "2026-07-11",
      activities,
      reservations,
    });

    expect(res.days).toHaveLength(2);
    expect(res.days[0]!.entries.map((e) => e.title)).toEqual([
      "Voo GRU -> POA",
      "Café Colonial",
      "Jantar no Centro",
    ]);
    expect(res.days[0]!.entries[0]!.linkLabel).toBe("Abrir mapa");
    expect(res.days[0]!.entries[2]!.linkUrl).toBe("https://bit.ly/jantar");
    expect(res.days[1]!.entries).toHaveLength(0);
    expect(res.undatedActivities.map((a) => a.title)).toEqual(["Lago Negro (se der tempo)"]);
  });

  it("separates confirmed reservations from pending tour/restaurant suggestions", () => {
    const rows = [
      { id: "1", title: "Voo LATAM", paid: true, confirmation_code: null },
      { id: "2", title: "Hotel Centro", paid: false, confirmation_code: "RES-999" },
      { id: "3", title: "Cantina Italiana", paid: false, confirmation_code: null },
      { id: "4", title: "Passeio de Barco", paid: false, confirmation_code: "   " },
    ] as unknown as Row<"reservations">[];

    const { confirmed, suggestions } = partitionReservationsForPdf(rows);
    expect(confirmed.map((r) => r.id)).toEqual(["1", "2"]);
    expect(suggestions.map((r) => r.id)).toEqual(["3", "4"]);
  });
});
