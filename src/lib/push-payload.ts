export interface StoredPushSubscription {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  userId: string;
  deviceLabel?: string;
  createdAt: string;
}

export interface PushNotificationPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
}

export function normalizePushConfig(rawNotificationSettings: unknown): {
  enabled: boolean;
  subscriptions: StoredPushSubscription[];
} {
  if (!rawNotificationSettings || typeof rawNotificationSettings !== "object") {
    return { enabled: true, subscriptions: [] };
  }
  const ns = rawNotificationSettings as Record<string, unknown>;
  const enabled = ns["push_enabled"] === false ? false : true;
  const rawSubs = Array.isArray(ns["push_subscriptions"]) ? ns["push_subscriptions"] : [];
  const subscriptions: StoredPushSubscription[] = [];

  for (const item of rawSubs) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const endpoint = typeof obj["endpoint"] === "string" ? obj["endpoint"].trim() : "";
    const userId = typeof obj["userId"] === "string" ? obj["userId"].trim() : "";
    const keys = obj["keys"] && typeof obj["keys"] === "object" ? (obj["keys"] as Record<string, unknown>) : null;
    const p256dh = keys && typeof keys["p256dh"] === "string" ? keys["p256dh"].trim() : "";
    const auth = keys && typeof keys["auth"] === "string" ? keys["auth"].trim() : "";
    if (!endpoint || !userId || !p256dh || !auth) continue;

    subscriptions.push({
      endpoint,
      keys: { p256dh, auth },
      userId,
      deviceLabel: typeof obj["deviceLabel"] === "string" ? obj["deviceLabel"] : undefined,
      createdAt: typeof obj["createdAt"] === "string" ? obj["createdAt"] : new Date().toISOString(),
    });
  }

  return { enabled, subscriptions };
}

export function upsertPushSubscription(
  list: StoredPushSubscription[],
  entry: StoredPushSubscription,
): StoredPushSubscription[] {
  const filtered = list.filter((s) => s.endpoint !== entry.endpoint);
  return [...filtered, entry];
}

export function removePushSubscription(
  list: StoredPushSubscription[],
  endpointsToRemove: string[],
): StoredPushSubscription[] {
  const removeSet = new Set(endpointsToRemove);
  return list.filter((s) => !removeSet.has(s.endpoint));
}

/**
 * Converte a mensagem formatada para WhatsApp em texto limpo e curto para notificação Push.
 */
export function formatWhatsAppTextForPush(text: string, maxLength = 220): string {
  const cleaned = text
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/_([^_]+)_/g, "$1")
    .replace(/🔗\s*Acesse:\s*https?:\/\/\S+/gi, "")
    .replace(/\n{2,}/g, "\n")
    .trim();

  if (cleaned.length <= maxLength) return cleaned;
  return `${cleaned.slice(0, maxLength - 1).trimEnd()}…`;
}

export function buildPushNotificationPayload(params: {
  event: "test" | "trip_created" | "trip_updated" | "trip_reminder" | "daily_schedule";
  tripId?: string;
  tripTitle?: string;
  destination?: string;
  formattedMessage: string;
}): PushNotificationPayload {
  const { event, tripId, tripTitle, destination, formattedMessage } = params;
  const label = tripTitle || destination || "Maluki Viagens";

  const titleByEvent: Record<typeof event, string> = {
    test: "🔔 Teste de Push — Maluki Viagens",
    trip_created: `✈️ Nova viagem: ${label}`,
    trip_updated: `✏️ Viagem atualizada: ${label}`,
    trip_reminder: `⏰ Lembrete: ${label}`,
    daily_schedule: `📅 Programação de hoje: ${label}`,
  };

  return {
    title: titleByEvent[event] || "Maluki Viagens",
    body: formatWhatsAppTextForPush(formattedMessage),
    url: tripId ? `/viagens/${tripId}` : "/viagens",
    tag: tripId ? `trip-${event}-${tripId}` : `maluki-${event}`,
  };
}
