import {
  normalizePushConfig,
  removePushSubscription,
  type PushNotificationPayload,
} from "@/lib/push-payload";

export function getVapidConfig() {
  const publicKey = (process.env["VAPID_PUBLIC_KEY"] || process.env["VITE_VAPID_PUBLIC_KEY"] || "").trim();
  const privateKey = (process.env["VAPID_PRIVATE_KEY"] || "").trim();
  const subject = (process.env["VAPID_SUBJECT"] || "mailto:contato@viagens.gooses.cc").trim();
  return {
    configured: Boolean(publicKey && privateKey),
    publicKey: publicKey || null,
    privateKey: privateKey || null,
    subject,
  };
}

export async function sendPushToFamilyMembers(params: {
  db: any;
  familyId: string;
  rawNotificationSettings: unknown;
  allowedUserIds?: string[];
  payload: PushNotificationPayload;
}): Promise<{ ok: boolean; sent: number; failed: number; pruned: number; message: string }> {
  const vapid = getVapidConfig();
  if (!vapid.configured || !vapid.publicKey || !vapid.privateKey) {
    return { ok: false, sent: 0, failed: 0, pruned: 0, message: "Chaves VAPID não configuradas no servidor." };
  }

  const { enabled, subscriptions } = normalizePushConfig(params.rawNotificationSettings);
  if (!enabled) {
    return { ok: false, sent: 0, failed: 0, pruned: 0, message: "Push notifications desativadas para a família." };
  }

  const allowedSet = params.allowedUserIds ? new Set(params.allowedUserIds) : null;
  const targets = allowedSet
    ? subscriptions.filter((s) => allowedSet.has(s.userId))
    : subscriptions;

  if (targets.length === 0) {
    return { ok: true, sent: 0, failed: 0, pruned: 0, message: "Nenhum dispositivo inscrito para receber push." };
  }

  const webpushMod = await import("web-push");
  const webpush = (webpushMod as unknown as { default?: typeof webpushMod }).default ?? webpushMod;

  webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
  const bodyStr = JSON.stringify(params.payload);

  const expiredEndpoints: string[] = [];
  let sent = 0;
  let failed = 0;

  await Promise.all(
    targets.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: sub.keys,
          },
          bodyStr,
          { TTL: 60 * 60 * 12 },
        );
        sent += 1;
      } catch (err: unknown) {
        failed += 1;
        const statusCode =
          err && typeof err === "object" && "statusCode" in err
            ? Number((err as { statusCode?: unknown }).statusCode)
            : 0;
        if (statusCode === 404 || statusCode === 410) {
          expiredEndpoints.push(sub.endpoint);
        } else {
          console.warn(`[Push] Falha ao enviar para ${sub.endpoint}:`, err);
        }
      }
    }),
  );

  if (expiredEndpoints.length > 0 && params.db) {
    try {
      const baseNs =
        params.rawNotificationSettings && typeof params.rawNotificationSettings === "object"
          ? { ...(params.rawNotificationSettings as Record<string, unknown>) }
          : {};
      baseNs["push_subscriptions"] = removePushSubscription(subscriptions, expiredEndpoints);
      await params.db.from("families").update({ notification_settings: baseNs }).eq("id", params.familyId);
    } catch (pruneErr) {
      console.warn("[Push] Falha ao limpar inscrições expiradas:", pruneErr);
    }
  }

  return {
    ok: sent > 0,
    sent,
    failed,
    pruned: expiredEndpoints.length,
    message: sent > 0 ? `Push enviado para ${sent} dispositivo(s).` : "Nenhum push entregue.",
  };
}
