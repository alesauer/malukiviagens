import { describe, expect, it } from "vitest";
import {
  cleanActivityNotes,
  getActivityOrder,
  sortDayActivities,
  withActivityOrder,
} from "./itinerary-order";

describe("itinerary-order", () => {
  it("extracts and cleans [ord:N] tags from notes", () => {
    expect(getActivityOrder("Chegar cedo [ord:2]")).toBe(2);
    expect(getActivityOrder("Sem ordem")).toBeNull();
    expect(cleanActivityNotes("Chegar cedo [ord:2]")).toBe("Chegar cedo");
    expect(cleanActivityNotes("[ord:0]")).toBe("");
    expect(withActivityOrder("Chegar cedo [ord:2]", 0)).toBe("Chegar cedo [ord:0]");
    expect(withActivityOrder(null, 3)).toBe("[ord:3]");
  });

  it("sorts by explicit [ord:N] first and falls back to time", () => {
    const list = [
      { id: "a", time: "08:00:00", notes: "Café [ord:2]" },
      { id: "b", time: "14:00:00", notes: "Museu [ord:0]" },
      { id: "c", time: "10:00:00", notes: null },
      { id: "d", time: "11:00:00", notes: "Almoço [ord:1]" },
    ];
    expect(sortDayActivities(list).map((x) => x.id)).toEqual(["b", "d", "a", "c"]);
  });
});
