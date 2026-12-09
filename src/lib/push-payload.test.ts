import { describe, expect, it } from "vitest";
import {
  buildPushNotificationPayload,
  formatWhatsAppTextForPush,
  normalizePushConfig,
  removePushSubscription,
  upsertPushSubscription,
} from "./push-payload";

describe("push-payload", () => {
  it("normalizes, upserts and removes push subscriptions cleanly", () => {
    const sub1 = {
      endpoint: "https://push.example/1",
      keys: { p256dh: "key1", auth: "auth1" },
      userId: "u1",
      createdAt: "2026-12-01T00:00:00Z",
    };
    const sub2 = {
      endpoint: "https://push.example/2",
      keys: { p256dh: "key2", auth: "auth2" },
      userId: "u2",
      createdAt: "2026-12-01T00:00:00Z",
    };

    const list1 = upsertPushSubscription([sub1], { ...sub1, userId: "u1-updated" });
    expect(list1).toHaveLength(1);
    expect(list1[0].userId).toBe("u1-updated");

    const list2 = upsertPushSubscription(list1, sub2);
    expect(list2).toHaveLength(2);

    const list3 = removePushSubscription(list2, ["https://push.example/1"]);
    expect(list3).toHaveLength(1);
    expect(list3[0].endpoint).toBe("https://push.example/2");

    const cfg = normalizePushConfig({ push_enabled: false, push_subscriptions: list3, invalid: 123 });
    expect(cfg.enabled).toBe(false);
    expect(cfg.subscriptions).toHaveLength(1);
  });

  it("formats WhatsApp message into clean push payload with trip URL", () => {
    const waText =
      "⏰ *Lembrete de Viagem — Família Maluki*\n\nFaltam apenas *5 dias* para a viagem!\n\n🔗 Acesse: https://viagens.gooses.cc";
    const clean = formatWhatsAppTextForPush(waText);
    expect(clean).not.toContain("*");
    expect(clean).not.toContain("https://viagens.gooses.cc");
    expect(clean).toContain("Lembrete de Viagem — Família Maluki");

    const payload = buildPushNotificationPayload({
      event: "trip_reminder",
      tripId: "trip-123",
      tripTitle: "Gramado",
      formattedMessage: waText,
    });
    expect(payload.title).toBe("⏰ Lembrete: Gramado");
    expect(payload.url).toBe("/viagens/trip-123");
  });
});
