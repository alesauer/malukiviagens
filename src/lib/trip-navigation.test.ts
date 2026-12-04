import { describe, expect, it } from "vitest";
import {
  TRIP_NAV_CATEGORIES,
  getCategoryBadgeCount,
  getCategoryForTab,
  getTabMeta,
  isValidTripTab,
} from "./trip-navigation";

describe("trip-navigation config", () => {
  it("groups all 10 trip features into exactly 5 main categories", () => {
    expect(TRIP_NAV_CATEGORIES.map((c) => c.id)).toEqual([
      "roteiro",
      "reservas",
      "financeiro",
      "preparacao",
      "mais",
    ]);

    const allTabs = TRIP_NAV_CATEGORIES.flatMap((cat) =>
      cat.directTab ? [cat.directTab] : (cat.items ?? []).map((i) => i.id),
    );
    expect(allTabs).toEqual([
      "roteiro",
      "hospedagem",
      "transporte",
      "restaurante",
      "ingresso",
      "gastos",
      "checklist",
      "documentos",
      "seguro",
      "emergencia",
    ]);
  });

  it("maps every tab back to its parent category and metadata", () => {
    expect(getCategoryForTab("roteiro").id).toBe("roteiro");
    expect(getCategoryForTab("hospedagem").id).toBe("reservas");
    expect(getCategoryForTab("transporte").id).toBe("reservas");
    expect(getCategoryForTab("restaurante").id).toBe("reservas");
    expect(getCategoryForTab("ingresso").id).toBe("reservas");
    expect(getCategoryForTab("gastos").id).toBe("financeiro");
    expect(getCategoryForTab("checklist").id).toBe("preparacao");
    expect(getCategoryForTab("documentos").id).toBe("preparacao");
    expect(getCategoryForTab("seguro").id).toBe("preparacao");
    expect(getCategoryForTab("emergencia").id).toBe("mais");

    expect(getTabMeta("checklist")?.label).toBe("Checklist e malas");
    expect(getTabMeta("seguro")?.label).toBe("Seguro-viagem");
  });

  it("sums badge counts per category and validates tab ids", () => {
    const reservas = TRIP_NAV_CATEGORIES.find((c) => c.id === "reservas")!;
    const preparacao = TRIP_NAV_CATEGORIES.find((c) => c.id === "preparacao")!;

    expect(
      getCategoryBadgeCount(reservas, {
        hospedagem: 2,
        transporte: 3,
        restaurante: 1,
        ingresso: 0,
      }),
    ).toBe(6);

    expect(
      getCategoryBadgeCount(preparacao, {
        checklist: 4,
        seguro: 1,
      }),
    ).toBe(5);

    expect(isValidTripTab("roteiro")).toBe(true);
    expect(isValidTripTab("emergencia")).toBe(true);
    expect(isValidTripTab("inexistente")).toBe(false);
    expect(isValidTripTab(undefined)).toBe(false);
  });
});
