import { describe, expect, it } from "vitest";
import { findLinkedActivityIds } from "./itinerary-sync";

describe("itinerary-sync", () => {
  const activities = [
    { id: "1", title: "SP → Recife", notes: "Companhia aérea: LATAM · Cód. ABC123" },
    { id: "2", title: "SP → Recife (Chegada)", notes: "Companhia aérea: LATAM · Cód. ABC123" },
    { id: "3", title: "Almoço", notes: "Gasto (Alimentação) · Pago por Pai" },
    { id: "4", title: "Checklist: Passaporte", notes: null },
    { id: "5", title: "Documento: voucher.pdf", notes: "Tipo: Voucher" },
    { id: "6", title: "Emergência: SAMU", notes: "Tel: 192" },
    { id: "7", title: "Passeio no centro", notes: null },
  ];

  it("matches both departure and return activities for a reservation", () => {
    expect(
      findLinkedActivityIds(activities, {
        type: "reservation",
        kind: "voo",
        title: "SP → Recife",
        confirmation_code: "ABC123",
      }),
    ).toEqual(["1", "2"]);
  });

  it("matches expense, checklist, document, and emergency timeline items", () => {
    expect(findLinkedActivityIds(activities, { type: "expense", description: "Almoço" })).toEqual(["3"]);
    expect(findLinkedActivityIds(activities, { type: "checklist", title: "Passaporte" })).toEqual(["4"]);
    expect(findLinkedActivityIds(activities, { type: "document", title: "voucher.pdf", file_name: "voucher.pdf" })).toEqual(["5"]);
    expect(findLinkedActivityIds(activities, { type: "emergency", name: "SAMU" })).toEqual(["6"]);
  });
});
