import { describe, expect, it } from "vitest";
import { GUIDED_TRIP_STEPS, nextGuidedStepIndex } from "./guided-trip-steps";

describe("guided-trip-steps", () => {
  it("covers all 12 trip elements starting with flights and accommodation", () => {
    expect(GUIDED_TRIP_STEPS).toHaveLength(12);
    expect(GUIDED_TRIP_STEPS[0]?.id).toBe("voo");
    expect(GUIDED_TRIP_STEPS[1]?.id).toBe("hospedagem");
    expect(GUIDED_TRIP_STEPS[11]?.id).toBe("emergencia");
  });

  it("advances step index up to completion", () => {
    expect(nextGuidedStepIndex(0)).toBe(1);
    expect(nextGuidedStepIndex(11)).toBe(12);
  });
});
