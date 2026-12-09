import { describe, expect, it } from "vitest";
import { parseConversationTripPlan, resolvePlanActivityDate } from "./conversation-plan";

describe("conversation-plan", () => {
  it("parses markdown-fenced JSON from AI into normalized ConversationTripPlan", () => {
    const raw = `\`\`\`json
{
  "summary": "Roteiro de 3 dias em Gramado com foco em passeios em família.",
  "suggestedTrip": {
    "title": "Férias em Gramado",
    "destination": "Gramado, RS",
    "suggestedDays": 3
  },
  "activities": [
    {
      "title": "Lago Negro",
      "dayOffset": 0,
      "time": "09:30",
      "location": "Gramado, RS",
      "estimated_cost": 0,
      "notes": "Levar casaco leve"
    },
    {
      "title": "Mini Mundo",
      "dayOffset": null,
      "time": null,
      "location": "Centro, Gramado",
      "estimated_cost": 98
    }
  ],
  "checklistItems": [
    { "title": "Casaco corta-vento", "kind": "mala_roupas" },
    { "title": "Protetor solar", "kind": "unknown_kind" }
  ],
  "generalNotes": "Comprar ingressos com antecedência."
}
\`\`\``;

    const plan = parseConversationTripPlan(raw);
    expect(plan.suggestedTrip.destination).toBe("Gramado, RS");
    expect(plan.activities).toHaveLength(2);
    expect(plan.activities[0].dayOffset).toBe(0);
    expect(plan.activities[1].dayOffset).toBeNull();
    expect(plan.checklistItems[0].kind).toBe("mala_roupas");
    expect(plan.checklistItems[1].kind).toBe("antes_viagem");
  });

  it("resolves dayOffset within trip dates and returns null when out of range or null", () => {
    expect(resolvePlanActivityDate("2026-11-20", "2026-11-23", 0)).toBe("2026-11-20");
    expect(resolvePlanActivityDate("2026-11-20", "2026-11-23", 2)).toBe("2026-11-22");
    expect(resolvePlanActivityDate("2026-11-20", "2026-11-23", 5)).toBeNull();
    expect(resolvePlanActivityDate("2026-11-20", "2026-11-23", null)).toBeNull();
  });
});
