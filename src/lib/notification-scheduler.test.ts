import { describe, expect, it } from "vitest";
import { calculateDaysDifference, getTodayDateString, shouldSendReminderForDay } from "./notification-scheduler";
import { buildFallbackDestinationTip, pickReminderTipFocus } from "./ai.functions";

describe("notification-scheduler", () => {
  it("calculateDaysDifference calculates positive remaining days correctly", () => {
    const diff = calculateDaysDifference("2026-11-20", "2026-11-13");
    expect(diff).toBe(7);
  });

  it("calculateDaysDifference returns 0 for same day", () => {
    const diff = calculateDaysDifference("2026-11-20", "2026-11-20");
    expect(diff).toBe(0);
  });

  it("calculateDaysDifference returns negative for past trips", () => {
    const diff = calculateDaysDifference("2026-11-10", "2026-11-13");
    expect(diff).toBe(-3);
  });

  it("getTodayDateString returns valid YYYY-MM-DD format", () => {
    const today = getTodayDateString();
    expect(today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("shouldSendReminderForDay triggers daily from max configured days down to 1", () => {
    expect(shouldSendReminderForDay(16, [15, 7, 1])).toBe(false);
    expect(shouldSendReminderForDay(15, [15, 7, 1])).toBe(true);
    expect(shouldSendReminderForDay(11, [15, 7, 1])).toBe(true);
    expect(shouldSendReminderForDay(10, [15, 7, 1])).toBe(true);
    expect(shouldSendReminderForDay(4, [15, 7, 1])).toBe(true);
    expect(shouldSendReminderForDay(1, [15, 7, 1])).toBe(true);
    expect(shouldSendReminderForDay(0, [15, 7, 1])).toBe(false);
    expect(shouldSendReminderForDay(5, [])).toBe(false);
  });

  it("diversifies reminder tip topics and activities across seeds", () => {
    const acts = [
      { title: "Lago Negro", location: "Gramado" },
      { title: "Mini Mundo", location: "Gramado" },
      { title: "Snowland", location: "Gramado" },
    ];
    const focus1 = pickReminderTipFocus({ activities: acts, daysLeft: 10, seed: 0 });
    const focus2 = pickReminderTipFocus({ activities: acts, daysLeft: 10, seed: 1 });
    const focus3 = pickReminderTipFocus({ activities: acts, daysLeft: 10, seed: 2 });

    expect(new Set([focus1.topic.id, focus2.topic.id, focus3.topic.id]).size).toBe(3);
    expect(new Set([focus1.activity?.title, focus2.activity?.title, focus3.activity?.title]).size).toBe(3);

    const tip1 = buildFallbackDestinationTip({ title: "Gramado", activities: acts, seed: 0 });
    const tip2 = buildFallbackDestinationTip({ title: "Gramado", activities: acts, seed: 1 });
    expect(tip1).not.toBe(tip2);
  });
});

