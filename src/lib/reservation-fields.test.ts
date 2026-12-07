import { describe, expect, it } from "vitest";
import {
  HIDDEN_FROM_ITINERARY_TAG,
  RESERVATION_KIND_ORDER,
  applicableReservationValues,
  buildTimelineActivitiesForReservation,
  cleanReservationNotes,
  itineraryReservations,
  reservationFields,
} from "./reservation-fields";

describe("reservation fields by type", () => {
  it("excludes travel insurance from the itinerary without removing other reservations or changing the source", () => {
    const reservations = ["seguro", "hospedagem", "voo", "onibus", "carro", "restaurante", "ingresso"].map((kind) => ({ kind, starts_at: "2026-11-09T12:00:00" }));
    expect(itineraryReservations(reservations).map((reservation) => reservation.kind)).toEqual(["hospedagem", "voo", "onibus", "carro", "restaurante", "ingresso"]);
    expect(reservations).toHaveLength(7);
    expect(reservations[0]?.kind).toBe("seguro");
  });
  it("does not request company or code for accommodation", () => {
    expect(reservationFields("hospedagem").provider).toBeNull();
    expect(reservationFields("hospedagem").code).toBeNull();
  });
  it("keeps airline, locator and flight times but not street address or maps for flights", () => {
    const fields = reservationFields("voo");
    expect(fields.provider).toBe("Companhia aérea");
    expect(fields.code).toBe("Localizador");
    expect(fields.start).toBe("Partida");
    expect(fields.end).toBe("Chegada");
    expect(fields.address).toBeNull();
  });
  it("discards irrelevant values after changing the type", () => {
    const values = { provider: "Empresa", confirmation_code: "ABC", ends_at: "2026-11-09T12:00", address: "Rua 1", maps_url: "https://maps.google.com" };
    expect(applicableReservationValues("hospedagem", values)).toEqual({ ...values, provider: "", confirmation_code: "" });
    expect(applicableReservationValues("voo", values)).toEqual({ ...values, address: "", maps_url: "" });
    expect(applicableReservationValues("restaurante", values)).toEqual({ ...values, provider: "", confirmation_code: "", ends_at: "" });
  });
  it("excludes reservations marked with HIDDEN_FROM_ITINERARY_TAG and strips the tag in cleanReservationNotes", () => {
    const rows = [
      { kind: "hospedagem", notes: `Check-in tardio ${HIDDEN_FROM_ITINERARY_TAG}` },
      { kind: "voo", notes: "LA 3591" },
    ];
    expect(itineraryReservations(rows)).toHaveLength(1);
    expect(itineraryReservations(rows)[0]?.kind).toBe("voo");
    expect(cleanReservationNotes(rows[0]?.notes)).toBe("Check-in tardio");
    expect(RESERVATION_KIND_ORDER).toHaveLength(7);
  });

  it("creates both departure and return/arrival timeline activities when flight ends on a different day", () => {
    const entries = buildTimelineActivitiesForReservation({
      kind: "voo",
      title: "SP → Recife",
      starts_at: "2026-12-10T08:00",
      ends_at: "2026-12-20T18:30",
      provider: "LATAM",
      confirmation_code: "XYZ123",
      cost: 1200,
    });

    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({ title: "SP → Recife", date: "2026-12-10", time: "08:00:00", estimated_cost: 1200 });
    expect(entries[1]).toMatchObject({ title: "SP → Recife (Chegada)", date: "2026-12-20", time: "18:30:00", estimated_cost: 0 });
  });
});