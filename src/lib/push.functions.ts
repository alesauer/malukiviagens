import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  normalizePushConfig,
  removePushSubscription,
  upsertPushSubscription,
} from "@/lib/push-payload";
import { getVapidConfig, sendPushToFamilyMembers } from "@/lib/push.server";

export const getPushStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const vapid = getVapidConfig();
    const { data: membership } = await context.supabase
      .from("family_members")
      .select("family_id")
      .eq("user_id", context.user.id)
      .limit(1)
      .maybeSingle();

    if (!membership?.family_id) {
      return {
        configured: vapid.configured,
        publicKey: vapid.publicKey,
        enabled: true,
        subscriptionCount: 0,
        userEndpoints: [] as string[],
      };
    }

    const { data: fam } = await context.supabase
      .from("families")
      .select("notification_settings")
      .eq("id", membership.family_id)
      .maybeSingle();

    const { enabled, subscriptions } = normalizePushConfig(fam?.notification_settings);
    return {
      configured: vapid.configured,
      publicKey: vapid.publicKey,
      enabled,
      subscriptionCount: subscriptions.length,
      userEndpoints: subscriptions.filter((s) => s.userId === context.user.id).map((s) => s.endpoint),
    };
  });

const SubscribeSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string().min(10),
    auth: z.string().min(6),
  }),
  deviceLabel: z.string().max(120).optional(),
});

export const subscribePushDevice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => SubscribeSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { data: membership } = await context.supabase
      .from("family_members")
      .select("family_id")
      .eq("user_id", context.user.id)
      .limit(1)
      .maybeSingle();

    if (!membership?.family_id) {
      throw new Error("Família não encontrada para este usuário.");
    }

    const { data: fam, error: famErr } = await context.supabase
      .from("families")
      .select("notification_settings")
      .eq("id", membership.family_id)
      .single();
    if (famErr) throw famErr;

    const currentNs =
      fam?.notification_settings && typeof fam.notification_settings === "object"
        ? { ...(fam.notification_settings as Record<string, unknown>) }
        : {};
    const { subscriptions } = normalizePushConfig(currentNs);

    const nextSubs = upsertPushSubscription(subscriptions, {
      endpoint: data.endpoint,
      keys: data.keys,
      userId: context.user.id,
      deviceLabel: data.deviceLabel,
      createdAt: new Date().toISOString(),
    });

    currentNs["push_subscriptions"] = nextSubs;
    if (currentNs["push_enabled"] === undefined) {
      currentNs["push_enabled"] = true;
    }

    const { error: updErr } = await context.supabase
      .from("families")
      .update({ notification_settings: currentNs as never })
      .eq("id", membership.family_id);
    if (updErr) throw updErr;

    return { ok: true, subscriptionCount: nextSubs.length };
  });

const UnsubscribeSchema = z.object({
  endpoint: z.string().url(),
});

export const unsubscribePushDevice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => UnsubscribeSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { data: membership } = await context.supabase
      .from("family_members")
      .select("family_id")
      .eq("user_id", context.user.id)
      .limit(1)
      .maybeSingle();

    if (!membership?.family_id) return { ok: true, subscriptionCount: 0 };

    const { data: fam } = await context.supabase
      .from("families")
      .select("notification_settings")
      .eq("id", membership.family_id)
      .maybeSingle();

    const currentNs =
      fam?.notification_settings && typeof fam.notification_settings === "object"
        ? { ...(fam.notification_settings as Record<string, unknown>) }
        : {};
    const { subscriptions } = normalizePushConfig(currentNs);
    const nextSubs = removePushSubscription(subscriptions, [data.endpoint]);
    currentNs["push_subscriptions"] = nextSubs;

    await context.supabase
      .from("families")
      .update({ notification_settings: currentNs as never })
      .eq("id", membership.family_id);

    return { ok: true, subscriptionCount: nextSubs.length };
  });

const TogglePushSchema = z.object({
  enabled: z.boolean(),
});

export const toggleFamilyPushEnabled = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => TogglePushSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { data: membership } = await context.supabase
      .from("family_members")
      .select("family_id, role")
      .eq("user_id", context.user.id)
      .limit(1)
      .maybeSingle();

    if (!membership?.family_id) throw new Error("Família não encontrada.");
    if (membership.role !== "admin") throw new Error("Apenas administradores podem alterar esta configuração.");

    const { data: fam } = await context.supabase
      .from("families")
      .select("notification_settings")
      .eq("id", membership.family_id)
      .maybeSingle();

    const currentNs =
      fam?.notification_settings && typeof fam.notification_settings === "object"
        ? { ...(fam.notification_settings as Record<string, unknown>) }
        : {};
    currentNs["push_enabled"] = data.enabled;

    const { error } = await context.supabase
      .from("families")
      .update({ notification_settings: currentNs as never })
      .eq("id", membership.family_id);
    if (error) throw error;

    return { ok: true, enabled: data.enabled };
  });

export const testPushNotification = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: membership } = await context.supabase
      .from("family_members")
      .select("family_id")
      .eq("user_id", context.user.id)
      .limit(1)
      .maybeSingle();

    if (!membership?.family_id) {
      return { ok: false, message: "Família não encontrada." };
    }

    const { data: fam } = await context.supabase
      .from("families")
      .select("name, notification_settings")
      .eq("id", membership.family_id)
      .maybeSingle();

    return sendPushToFamilyMembers({
      db: context.supabase,
      familyId: membership.family_id,
      rawNotificationSettings: fam?.notification_settings,
      allowedUserIds: [context.user.id],
      payload: {
        title: "🔔 Teste de Push — Maluki Viagens",
        body: `Olá! As notificações Push do app estão funcionando para ${fam?.name || "sua família"}.`,
        url: "/viagens",
        tag: "maluki-test-push",
      },
    });
  });
