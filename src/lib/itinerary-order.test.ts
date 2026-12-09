import { describe, expect, it } from "vitest";
import {
  cleanActivityNotes,
  getActivityDocIds,
  getActivityMapsUrl,
  getActivityOrder,
  getActivitySiteUrl,
  normalizeExternalUrl,
  sortDayActivities,
  withActivityDocIds,
  withActivityMapsUrl,
  withActivityOrder,
  withActivitySiteUrl,
} from "./itinerary-order";

describe("itinerary-order", () => {
  it("extracts and cleans [ord:N], [maps:...], and [doc:...] tags from notes", () => {
    expect(getActivityOrder("Chegar cedo [ord:2]")).toBe(2);
    expect(getActivityOrder("Sem ordem")).toBeNull();
    expect(cleanActivityNotes("Chegar cedo [ord:2]")).toBe("Chegar cedo");
    expect(cleanActivityNotes("[ord:0]")).toBe("");
    expect(withActivityOrder("Chegar cedo [ord:2]", 0)).toBe("Chegar cedo [ord:0]");
    expect(withActivityOrder(null, 3)).toBe("[ord:3]");

    const withMap = withActivityMapsUrl("Chegar cedo [ord:1]", "https://www.google.com/maps/search/?api=1&query=-29.3,-50.8");
    expect(withMap).toContain("[maps:https://www.google.com/maps/search/?api=1&query=-29.3,-50.8]");
    expect(getActivityMapsUrl(withMap)).toBe("https://www.google.com/maps/search/?api=1&query=-29.3,-50.8");
    expect(cleanActivityNotes(withMap)).toBe("Chegar cedo");

    const withDocs = withActivityDocIds(withMap, ["doc-1", "doc-2"]);
    expect(getActivityDocIds(withDocs)).toEqual(["doc-1", "doc-2"]);
    expect(cleanActivityNotes(withDocs)).toBe("Chegar cedo");

    const withSite = withActivitySiteUrl(withDocs, "restaurante.com.br/menu");
    expect(getActivitySiteUrl(withSite)).toBe("https://restaurante.com.br/menu");
    expect(cleanActivityNotes(withSite)).toBe("Chegar cedo");
    expect(getActivityDocIds(withSite)).toEqual(["doc-1", "doc-2"]);
    expect(normalizeExternalUrl("javascript:alert(1)")).toBe("");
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
