import { describe, expect, it } from "vitest";
import {
  addDaysToIso,
  buildDestinationItineraryActivities,
  buildTripDescriptionWithDestinations,
  diffDaysIso,
  formatDestinationsStayBlock,
  formatDestinationsSummary,
  type TripDestinationDraft,
} from "./trip-destinations";

describe("trip-destinations", () => {
  it("formats multiple destinations with slash separator for world-map compatibility", () => {
    const dests: TripDestinationDraft[] = [
      { id: "1", name: "Paris, França", days: "4", start_date: "2026-07-10", end_date: "2026-07-14" },
      { id: "2", name: "  ", days: "", start_date: "", end_date: "" },
      { id: "3", name: "Roma, Itália", days: "3", start_date: "2026-07-14", end_date: "2026-07-17" },
    ];

    expect(formatDestinationsSummary(dests)).toBe("Paris, França / Roma, Itália");
  });

  it("calculates end date and day difference accurately", () => {
    expect(addDaysToIso("2026-07-10", 4)).toBe("2026-07-14");
    expect(diffDaysIso("2026-07-10", "2026-07-14")).toBe(4);
    expect(diffDaysIso("2026-07-14", "2026-07-10")).toBeNull();
  });

  it("builds stay block and combines with user notes", () => {
    const dests: TripDestinationDraft[] = [
      { id: "1", name: "Paris, França", days: "4", start_date: "2026-07-10", end_date: "2026-07-14" },
      { id: "2", name: "Roma, Itália", days: "3", start_date: "2026-07-14", end_date: "2026-07-17" },
    ];

    const block = formatDestinationsStayBlock(dests);
    expect(block).toContain("📍 Destinos e permanência:");
    expect(block).toContain("1. Paris, França — 4 dias (10/07/2026 a 14/07/2026)");
    expect(block).toContain("2. Roma, Itália — 3 dias (14/07/2026 a 17/07/2026)");

    const full = buildTripDescriptionWithDestinations("Levar adaptador europeu.", dests);
    expect(full).toContain("1. Paris, França");
    expect(full).toContain("Levar adaptador europeu.");
  });

  it("omits stay block for single destination without stay details", () => {
    const dests: TripDestinationDraft[] = [
      { id: "1", name: "Gramado, RS", days: "", start_date: "", end_date: "" },
    ];

    expect(formatDestinationsStayBlock(dests)).toBe("");
    expect(buildTripDescriptionWithDestinations("Viagem de inverno.", dests)).toBe("Viagem de inverno.");
  });

  it("builds itinerary activities for destinations with arrival and departure dates", () => {
    const dests: TripDestinationDraft[] = [
      { id: "1", name: "Suíça", days: "3", start_date: "1997-07-24", end_date: "1997-07-27" },
      { id: "2", name: "Espanha", days: "3", start_date: "1997-07-27", end_date: "1997-07-30" },
      { id: "3", name: "Portugal", days: "2", start_date: "", end_date: "" },
    ];

    const acts = buildDestinationItineraryActivities("trip-1", "fam-1", dests);
    expect(acts).toHaveLength(4);
    expect(acts[0]).toMatchObject({
      trip_id: "trip-1",
      family_id: "fam-1",
      title: "Chegada em Suíça",
      date: "1997-07-24",
      location: "Suíça",
    });
    expect(acts[1]).toMatchObject({
      title: "Saída de Suíça",
      date: "1997-07-27",
      location: "Suíça",
    });
    expect(acts[2]).toMatchObject({
      title: "Chegada em Espanha",
      date: "1997-07-27",
    });
    expect(acts[3]).toMatchObject({
      title: "Saída de Espanha",
      date: "1997-07-30",
    });
  });
});
