import { describe, expect, it } from "vitest";
import { daysUntil, soonCountdownLabel, tripDays, tripLength, tripPhase } from "./format";

const today = new Date(2026, 10, 9); // 9 Nov 2026

describe("trip dates", () => {
  it("counts days until trip start", () => {
    expect(daysUntil("2026-11-19", today)).toBe(10);
  });
  it("trip length includes both ends", () => {
    expect(tripLength("2026-12-20", "2026-12-27")).toBe(8);
  });
  it("lists every day of the trip", () => {
    expect(tripDays("2026-12-30", "2027-01-02")).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
  });
  it("a trip happening today is in progress", () => {
    expect(tripPhase("2026-11-08", "2026-11-12", today)).toBe("em_andamento");
    expect(tripPhase("2026-11-01", "2026-11-05", today)).toBe("realizada");
  });
  it("shows countdown label only when 10 days or less remain", () => {
    expect(soonCountdownLabel("2026-11-20", "2026-11-25", today)).toBeNull(); // 11 days
    expect(soonCountdownLabel("2026-11-19", "2026-11-25", today)).toBe("Faltam 10 dias");
    expect(soonCountdownLabel("2026-11-11", "2026-11-15", today)).toBe("Faltam 2 dias");
    expect(soonCountdownLabel("2026-11-10", "2026-11-15", today)).toBe("Falta 1 dia");
    expect(soonCountdownLabel("2026-11-09", "2026-11-15", today)).toBeNull(); // starts today
    expect(soonCountdownLabel("2026-11-01", "2026-11-05", today)).toBeNull(); // past
  });
});
