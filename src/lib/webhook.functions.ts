import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabase } from "@/integrations/supabase/client";
import { dispatchWhatsAppViaConfig, parseEvolutionEndpoint } from "@/lib/evolution";
import { normalizeWhatsApp } from "@/lib/phone";
import { generateReminderDestinationTip } from "@/lib/ai.functions";
import { getActivityDocIds } from "@/lib/itinerary-order";
import { buildShortDocUrl, buildShortTripPdfUrl, ensureShortDocLinks } from "@/lib/short-doc-link";
import { cleanReservationNotes, reservationFields } from "@/lib/reservation-fields";
import { extractAccessLink } from "@/lib/trip-pdf";
import { fetchTripWeather, formatDailyWeatherText } from "@/lib/weather";
import { buildPushNotificationPayload, normalizePushConfig } from "@/lib/push-payload";
import { sendPushToFamilyMembers } from "@/lib/push.server";
import {
  buildPersonalizedWhatsAppMessage,
  mergeNotificationSettings,
  type CheckinReservationInfo,
  type FamilyNotificationSettings,
} from "@/lib/notification-settings";

export type WebhookEventKind =
  | "test"
  | "trip_created"
  | "trip_updated"
  | "trip_reminder"
  | "daily_schedule"
  | "trip_pdf_vespera"
  | "checkin_reminder";

export type WebhookMessageType =
  | "nova_viagem"
  | "programacao_do_dia"
  | "lembrete_viagem"
  | "atualizacao_viagem"
  | "roteiro_pdf_vespera"
  | "alerta_checkin"
  | "teste";

export interface WebhookControlData {
  type: WebhookMessageType;
  action: WebhookEventKind;
  description: string;
  category: "viagem" | "roteiro" | "sistema";
  target_channel: "whatsapp" | "email" | "all";
}

export interface WebhookActivityItem {
  title: string;
  time?: string | null;
  location?: string | null;
  documents?: Array<{ title: string; url: string }>;
}

export interface WebhookRecipient {
  name: string;
  email?: string | undefined;
  phone?: string | undefined;
}

export interface WebhookTripData {
  id?: string | undefined;
  title: string;
  destination?: string | undefined;
  start_date: string;
  end_date: string;
  category?: string | undefined;
  budget?: number | undefined;
  days_count?: number | undefined;
}

export interface WebhookPayload {
  event: WebhookEventKind;
  message_type: WebhookMessageType;
  control: WebhookControlData;
  timestamp: string;
  family: {
    id: string;
    name: string;
  };
  trip: WebhookTripData;
  recipients: WebhookRecipient[];
  formatted_message: string;
  whatsapp_message?: string;
  target_date?: string;
  notification_settings?: any;
  daily_activities?: WebhookActivityItem[] | undefined;
}

/**
 * Retorna os dados de controle para o n8n rotear via Switch / IF
 */
export function getControlDataForEvent(event: WebhookEventKind): WebhookControlData {
  switch (event) {
    case "trip_created":
      return {
        type: "nova_viagem",
        action: "trip_created",
        description: "Nova Viagem Cadastrada",
        category: "viagem",
        target_channel: "all",
      };
    case "daily_schedule":
      return {
        type: "programacao_do_dia",
        action: "daily_schedule",
        description: "Programação do Dia",
        category: "roteiro",
        target_channel: "whatsapp",
      };
    case "trip_reminder":
      return {
        type: "lembrete_viagem",
        action: "trip_reminder",
        description: "Lembrete de Viagem",
        category: "viagem",
        target_channel: "all",
      };
    case "trip_updated":
      return {
        type: "atualizacao_viagem",
        action: "trip_updated",
        description: "Atualização de Viagem",
        category: "viagem",
        target_channel: "all",
      };
    case "trip_pdf_vespera":
      return {
        type: "roteiro_pdf_vespera",
        action: "trip_pdf_vespera",
        description: "PDF do Roteiro (Véspera)",
        category: "roteiro",
        target_channel: "all",
      };
    case "checkin_reminder":
      return {
        type: "alerta_checkin",
        action: "checkin_reminder",
        description: "Alerta de Check-in (48h antes)",
        category: "viagem",
        target_channel: "all",
      };
    case "test":
    default:
      return {
        type: "teste",
        action: "test",
        description: "Teste de Conexão",
        category: "sistema",
        target_channel: "all",
      };
  }
}

/**
 * Monta a mensagem pré-formatada amigável para envio direto no WhatsApp (via Evolution API, Z-API, Baileys, etc.)
 */
export function buildTripWhatsAppMessage({
  event,
  trip,
  familyName,
  activities,
  date,
  daysLeft,
  destinationTip,
  weatherText,
  changeSummary,
  tripPdfUrl,
  checkinItems,
  notificationSettings,
}: {
  event: WebhookEventKind;
  trip: WebhookTripData;
  familyName: string;
  activities?: WebhookActivityItem[] | undefined;
  date?: string | undefined;
  daysLeft?: number | undefined;
  destinationTip?: string | undefined;
  weatherText?: string | undefined;
  changeSummary?: string | undefined;
  tripPdfUrl?: string | undefined;
  checkinItems?: CheckinReservationInfo[] | undefined;
  notificationSettings?: FamilyNotificationSettings | null | undefined;
}): string {
  if (notificationSettings) {
    const s = mergeNotificationSettings(notificationSettings);
    const eventMap: Record<
      WebhookEventKind,
      | "nova_viagem"
      | "programacao_do_dia"
      | "lembrete_viagem"
      | "atualizacao_viagem"
      | "roteiro_pdf_vespera"
      | "alerta_checkin"
      | "teste"
    > = {
      trip_created: "nova_viagem",
      daily_schedule: "programacao_do_dia",
      trip_reminder: "lembrete_viagem",
      trip_updated: "atualizacao_viagem",
      trip_pdf_vespera: "roteiro_pdf_vespera",
      checkin_reminder: "alerta_checkin",
      test: "teste",
    };

    return buildPersonalizedWhatsAppMessage({
      event: eventMap[event] || "nova_viagem",
      settings: s,
      familyName,
      trip: {
        title: trip.title,
        destination: trip.destination,
        start_date: trip.start_date,
        end_date: trip.end_date,
        budget: trip.budget,
        category: trip.category,
        days_count: trip.days_count,
      },
      activities: activities || [],
      date,
      daysLeft,
      destinationTip,
      weatherText,
      changeSummary,
      tripPdfUrl,
      checkinItems,
    });
  }

  const pad = (d: string) => {
    try {
      const [y, m, day] = d.split("-");
      return `${day}/${m}/${y}`;
    } catch {
      return d;
    }
  };

  const periodStr = `${pad(trip.start_date)} até ${pad(trip.end_date)}`;
  const daysText = trip.days_count ? ` (${trip.days_count} ${trip.days_count === 1 ? "dia" : "dias"})` : "";

  if (event === "test") {
    return (
      `🔔 *Teste de Integração — Maluki Viagens*\n\n` +
      `Olá! Este é um envio de teste direto do *Maluki Viagens* via *Evolution API* para o WhatsApp.\n\n` +
      `👨‍👩‍👧‍👦 *Família:* ${familyName}\n` +
      `📍 *Destino exemplo:* ${trip.destination || "Gramado, RS"}\n` +
      `📅 *Período exemplo:* ${periodStr}${daysText}\n\n` +
      `✅ Sua integração com o WhatsApp está funcionando e pronta para enviar os alertas de viagens!\n\n` +
      `🔗 Acesse: https://viagens.gooses.cc`
    );
  }

  if (event === "daily_schedule") {
    const today = new Date().toISOString().split("T")[0] || "";
    const formattedDate = date ? pad(date) : pad(today);
    const acts = (activities || []).map((a) => {
      const timePart = a.time ? `• *${a.time}* - ` : "• ";
      const locPart = a.location ? ` (${a.location})` : "";
      return `${timePart}${a.title}${locPart}`;
    });

    const actsList = acts.length > 0
      ? acts.join("\n")
      : "• Nenhuma atividade específica agendada para hoje.";

    return (
      `📅 *Programação do Dia — ${familyName}*\n\n` +
      `🧳 *${trip.title}*\n` +
      `📆 *Data:* ${formattedDate}\n` +
      (trip.destination ? `📍 *Destino:* ${trip.destination}\n\n` : "\n") +
      `*Atividades planejadas:*\n` +
      actsList +
      `\n\n🌟 Tenham um excelente dia de viagem!` +
      `\n🔗 Acesse: https://viagens.gooses.cc` +
      (weatherText?.trim() ? `\n\n${weatherText.trim()}` : "")
    );
  }

  if (event === "trip_reminder") {
    const countdownLine =
      daysLeft === undefined
        ? "A sua viagem está chegando!"
        : daysLeft <= 0
          ? "É hoje! Sua viagem começa hoje!"
          : `Faltam apenas *${daysLeft} ${daysLeft === 1 ? "dia" : "dias"}* para a sua viagem!`;

    const tipBlock = destinationTip?.trim()
      ? `\n\n💡 *Dica de hoje sobre o destino:*\n${destinationTip.trim()}`
      : "";

    return (
      `⏰ *Lembrete de Viagem — ${familyName}*\n\n` +
      `${countdownLine}\n\n` +
      `🧳 *${trip.title}*\n` +
      `📍 *Destino:* ${trip.destination || "Não informado"}\n` +
      `📅 *Início:* ${pad(trip.start_date)}` +
      tipBlock +
      `\n\n📋 Não esqueça de conferir o checklist de malas e reservas no Maluki Viagens!` +
      `\n🔗 Acesse: https://viagens.gooses.cc`
    );
  }

  if (event === "trip_updated") {
    return (
      `✏️ *Atualização de Viagem — ${familyName}*\n\n` +
      `A viagem *${trip.title}* foi atualizada.\n\n` +
      `📍 *Destino:* ${trip.destination || "Não informado"}\n` +
      `📅 *Período:* ${periodStr}${daysText}\n\n` +
      `Confira o roteiro e os detalhes atualizados no aplicativo.\n` +
      `🔗 Acesse: https://viagens.gooses.cc`
    );
  }

  if (event === "trip_pdf_vespera") {
    return (
      `📄 *Roteiro em PDF — ${familyName}*\n\n` +
      `Amanhã começa a sua viagem! Baixe o roteiro completo em PDF:\n\n` +
      `🧳 *${trip.title}*\n` +
      `📍 *Destino:* ${trip.destination || "Não informado"}\n` +
      `📅 *Período:* ${periodStr}${daysText}\n\n` +
      (tripPdfUrl ? `📥 *Baixar Roteiro PDF:* ${tripPdfUrl}\n\n` : "") +
      `🔗 Acesse: https://viagens.gooses.cc`
    );
  }

  if (event === "checkin_reminder") {
    const itemsBlock = (checkinItems || []).length > 0
      ? "\n\n*Reservas / Check-ins previstos:*\n" +
        (checkinItems || [])
          .map((item) => {
            const details = [
              item.provider ? `Companhia/Local: ${item.provider}` : null,
              item.confirmationCode ? `Localizador: *${item.confirmationCode}*` : null,
              item.startsAtFormatted ? `Horário: ${item.startsAtFormatted}` : null,
              item.address ? `Endereço: ${item.address}` : null,
            ]
              .filter(Boolean)
              .join(" · ");
            return `• *${item.kindLabel}:* ${item.title}${details ? ` (${details})` : ""}`;
          })
          .join("\n")
      : "\n\nFaltam *48 horas* para a viagem! Verifique o check-in online das suas reservas no app.";

    return (
      `🛫 *Hora de fazer o Check-in! — ${familyName}*\n\n` +
      `🧳 *${trip.title}*\n` +
      `📍 *Destino:* ${trip.destination || "Não informado"}\n` +
      `📅 *Início:* ${pad(trip.start_date)}` +
      itemsBlock +
      `\n\n🔗 Acesse: https://viagens.gooses.cc`
    );
  }

  // Default: trip_created
  return (
    `✈️ *Nova Viagem Planejada — ${familyName}*\n\n` +
    `Uma nova viagem foi cadastrada para a família!\n\n` +
    `🧳 *${trip.title}*\n` +
    `📍 *Destino:* ${trip.destination || "Não informado"}\n` +
    `📅 *Período:* ${periodStr}${daysText}\n` +
    (trip.category ? `🏷️ *Tipo:* ${trip.category}\n` : "") +
    (trip.budget ? `💰 *Orçamento:* R$ ${trip.budget.toFixed(2)}\n` : "") +
    `\n🌟 Acesse o Maluki Viagens para planejar o roteiro e o checklist juntos!\n` +
    `🔗 Acesse: https://viagens.gooses.cc`
  );
}

const TestWebhookSchema = z.object({
  webhookUrl: z.string().url("A URL deve ser válida (iniciando com http:// ou https://)"),
  webhookSecret: z.string().optional(),
  familyName: z.string().optional(),
  familyId: z.string().optional(),
  testPhone: z.string().optional(),
});

/**
 * Server function para testar o envio direto para a Evolution API (ou webhook genérico)
 */
export const testWebhookConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => TestWebhookSchema.parse(d))
  .handler(async ({ data, context }) => {
    const startMs = Date.now();
    const familyName = data.familyName || "Família Maluki";
    const familyId = data.familyId || "test-family-id";

    const testTrip: WebhookTripData = {
      id: "teste-viagem-001",
      title: "Férias em Família (Exemplo de Teste)",
      destination: "Gramado, RS",
      start_date: "2026-11-20",
      end_date: "2026-11-25",
      category: "Férias",
      budget: 3500.0,
      days_count: 6,
    };

    const userEmail = (context.claims?.email as string) || "viajante@malukiviagens.com";
    const userName = userEmail.split("@")[0] || "Viajante";
    const parsedEndpoint = parseEvolutionEndpoint(data.webhookUrl);

    let targetPhone = data.testPhone?.trim() || "";
    if (parsedEndpoint.isEvolution && !targetPhone) {
      const { data: profile } = await context.supabase
        .from("profiles")
        .select("phone")
        .eq("id", context.user.id)
        .maybeSingle();
      targetPhone = profile?.phone || "";
    }

    if (parsedEndpoint.isEvolution && !normalizeWhatsApp(targetPhone)) {
      return {
        ok: false,
        status: 400,
        durationMs: Date.now() - startMs,
        message: "Informe um número de WhatsApp para receber a mensagem de teste (ou cadastre seu telefone no perfil).",
      };
    }

    const control = getControlDataForEvent("test");
    const formattedMessage = buildTripWhatsAppMessage({
      event: "test",
      trip: testTrip,
      familyName,
    });

    const recipients: WebhookRecipient[] = [
      {
        name: userName,
        email: userEmail,
        phone: targetPhone ? normalizeWhatsApp(targetPhone) : "+5531999998888",
      },
    ];

    const payload: WebhookPayload = {
      event: "test",
      message_type: control.type,
      control,
      timestamp: new Date().toISOString(),
      family: {
        id: familyId,
        name: familyName,
      },
      trip: testTrip,
      recipients,
      formatted_message: formattedMessage,
    };

    const result = await dispatchWhatsAppViaConfig({
      url: data.webhookUrl,
      secret: data.webhookSecret,
      recipients,
      text: formattedMessage,
      fallbackPayload: payload,
      timeoutMs: 10000,
    });

    const durationMs = Date.now() - startMs;
    return {
      ok: result.ok,
      status: result.status,
      durationMs,
      message: result.ok ? `${result.message} (${durationMs}ms)` : result.message,
    };
  });

const DispatchWebhookSchema = z.object({
  tripId: z.string().uuid(),
  event: z.enum([
    "trip_created",
    "trip_updated",
    "trip_reminder",
    "daily_schedule",
    "trip_pdf_vespera",
    "checkin_reminder",
  ]),
  targetDate: z.string().optional(),
  changeSummary: z.string().max(240).optional(),
  reservationIds: z.array(z.string().uuid()).optional(),
});

async function loadCheckinReservationsInfo(
  db: any,
  tripId: string,
  reservationIds?: string[],
): Promise<CheckinReservationInfo[]> {
  let query = db
    .from("reservations")
    .select("id, kind, title, provider, confirmation_code, starts_at, address, maps_url, notes")
    .eq("trip_id", tripId)
    .order("starts_at", { ascending: true, nullsFirst: false });

  if (reservationIds && reservationIds.length > 0) {
    query = query.in("id", reservationIds);
  } else {
    query = query.in("kind", ["voo", "hospedagem", "carro", "transporte"]);
  }

  const { data: rows, error } = await query;
  if (error || !rows) {
    return [];
  }

  return rows.map((r: any) => {
    const fields = reservationFields(r.kind);
    const startsAtFormatted = r.starts_at
      ? new Date(r.starts_at).toLocaleString("pt-BR", {
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        })
      : null;
    const link = extractAccessLink(r.maps_url, r.notes);
    return {
      title: r.title,
      kindLabel: fields.tabLabel,
      provider: r.provider,
      confirmationCode: r.confirmation_code,
      startsAtFormatted,
      address: r.address,
      notes: cleanReservationNotes(r.notes) || null,
      linkUrl: link?.url ?? null,
    };
  });
}

function computeTripDaysMetrics(startDate: string, endDate: string): { daysCount?: number; daysLeft?: number } {
  try {
    const start = new Date(startDate + "T00:00:00Z");
    const end = new Date(endDate + "T00:00:00Z");
    const daysCount = Math.round((end.getTime() - start.getTime()) / 86400000) + 1;
    const today = new Date(new Date().toISOString().split("T")[0] + "T00:00:00Z");
    const daysLeft = Math.max(0, Math.round((start.getTime() - today.getTime()) / 86400000));
    return { daysCount, daysLeft };
  } catch {
    return {};
  }
}

async function loadDailyActivitiesWithDocs(
  db: any,
  familyId: string,
  familyNotifSettings: Record<string, unknown> | null | undefined,
  tripId: string,
  targetDate: string,
): Promise<WebhookActivityItem[]> {
  const { data: acts, error: actsErr } = await db
    .from("activities")
    .select("title, time, location, notes")
    .eq("trip_id", tripId)
    .eq("date", targetDate)
    .order("time", { ascending: true, nullsFirst: false });

  if (actsErr) {
    console.warn("[Webhook] Erro ao buscar atividades:", actsErr);
    return [];
  }

  const rawActs = acts || [];
  const docIdsByAct = rawActs.map((a: any) => getActivityDocIds(a.notes));
  const resIdsByAct = rawActs.map((a: any) => {
    const m = typeof a.notes === "string" ? a.notes.match(/\[ref:([^\]]+)\]/) : null;
    return m?.[1] || null;
  });

  const allDocIds = new Set(docIdsByAct.flat());
  const allResIds = new Set(resIdsByAct.filter((id: string | null): id is string => Boolean(id)));

  const docUrlById = new Map<string, { title: string; url: string }>();
  const docsByResId = new Map<string, Array<{ title: string; url: string }>>();

  if (allDocIds.size > 0 || allResIds.size > 0) {
    const { data: tripDocs } = await db
      .from("documents")
      .select("id, title, file_name, reservation_id")
      .eq("trip_id", tripId);

    const matchedDocs = (tripDocs || []).filter(
      (d: any) => allDocIds.has(d.id) || (d.reservation_id && allResIds.has(d.reservation_id)),
    );

    const appUrl = (process.env["SITE_URL"] || "http://viagens.gooses.cc").replace(/\/+$/, "");
    let codeByDocId = new Map<string, string>();

    if (matchedDocs.length > 0) {
      const currentNs =
        familyNotifSettings && typeof familyNotifSettings === "object" ? familyNotifSettings : {};
      const { entries, codeByDocId: ensuredMap, changed } = ensureShortDocLinks(
        currentNs["shortLinks"],
        matchedDocs.map((d: any) => d.id),
      );
      codeByDocId = ensuredMap;

      if (changed) {
        const { error: saveErr } = await db
          .from("families")
          .update({
            notification_settings: {
              ...currentNs,
              shortLinks: entries,
            },
          })
          .eq("id", familyId);
        if (saveErr) {
          codeByDocId = new Map();
        }
      }
    }

    for (const d of matchedDocs) {
      const shortCode = codeByDocId.get(d.id);
      const url = shortCode ? `${appUrl}/s/${shortCode}` : buildShortDocUrl(appUrl, d.id);
      const entry = { title: d.title || d.file_name || "Documento", url };
      if (allDocIds.has(d.id)) {
        docUrlById.set(d.id, entry);
      }
      if (d.reservation_id && allResIds.has(d.reservation_id)) {
        const list = docsByResId.get(d.reservation_id) || [];
        list.push(entry);
        docsByResId.set(d.reservation_id, list);
      }
    }
  }

  return rawActs.map((a: any, idx: number) => {
    const linked: Array<{ title: string; url: string }> = [];
    const seenUrls = new Set<string>();
    for (const id of docIdsByAct[idx]) {
      const doc = docUrlById.get(id);
      if (doc && !seenUrls.has(doc.url)) {
        seenUrls.add(doc.url);
        linked.push(doc);
      }
    }
    const resId = resIdsByAct[idx];
    if (resId) {
      for (const doc of docsByResId.get(resId) || []) {
        if (!seenUrls.has(doc.url)) {
          seenUrls.add(doc.url);
          linked.push(doc);
        }
      }
    }
    return {
      title: a.title,
      time: a.time,
      location: a.location,
      ...(linked.length > 0 ? { documents: linked } : {}),
    };
  });
}

async function resolveDailyWeatherText(
  tripData: WebhookTripData,
  targetDate: string,
): Promise<string | undefined> {
  try {
    const dest = tripData.destination || tripData.title;
    const forecast = await fetchTripWeather({
      destination: dest,
      startDate: targetDate,
      endDate: targetDate,
    });
    return formatDailyWeatherText(forecast, targetDate);
  } catch {
    return undefined;
  }
}

async function resolveReminderDestinationTip(
  db: any,
  familyId: string,
  tripData: WebhookTripData,
  daysLeft?: number,
): Promise<string | undefined> {
  const { data: acts, error } = await db
    .from("activities")
    .select("title, date, time, location, notes")
    .eq("trip_id", tripData.id)
    .order("date", { ascending: true })
    .order("time", { ascending: true, nullsFirst: false })
    .limit(40);

  if (error) {
    console.warn("[Webhook] Erro ao buscar roteiro para dica de destino:", error);
  }

  return generateReminderDestinationTip({
    db,
    familyId,
    trip: tripData,
    activities: acts || [],
    daysLeft,
  });
}

/**
 * Executa o disparo real do alerta de viagem usando o cliente Supabase fornecido
 * (permite uso tanto por chamadas autenticadas quanto pelo worker automático em background).
 */
export async function executeTripAlertDispatch(
  db: any,
  data: z.infer<typeof DispatchWebhookSchema>
): Promise<{ ok: boolean; status?: number; message: string }> {
  try {

      // 1. Busca os dados da viagem usando o cliente autenticado
      const { data: trip, error: tripErr } = await db
        .from("trips")
        .select("*")
        .eq("id", data.tripId)
        .maybeSingle();

      if (tripErr || !trip) {
        console.error("[Webhook] Erro ao buscar viagem:", tripErr);
        return { ok: false, message: `Viagem não encontrada: ${tripErr?.message || "Registro não localizado"}` };
      }

      // 2. Busca as configurações de webhook da família
      const { data: family, error: famErr } = await db
        .from("families")
        .select("id, name, webhook_url, webhook_enabled, webhook_secret, webhook_events, notification_settings")
        .eq("id", trip.family_id)
        .maybeSingle();

      if (famErr || !family) {
        console.error("[Webhook] Erro ao buscar família:", famErr);
        return { ok: false, message: `Família não encontrada: ${famErr?.message || "Registro não localizado"}` };
      }

      const whatsappActive = Boolean(family.webhook_enabled && family.webhook_url?.trim());
      const pushCfg = normalizePushConfig(family.notification_settings);
      const pushActive = pushCfg.enabled && pushCfg.subscriptions.length > 0;

      if (!whatsappActive && !pushActive) {
        console.log(`[Alertas] WhatsApp e Push desabilitados para a família ${family.name} (${family.id})`);
        return { ok: false, message: "WhatsApp e Push desabilitados para esta família." };
      }

      // 3. Validação das preferências de alertas da família
      const famNotif = family.notification_settings as unknown as FamilyNotificationSettings | null;

      if (data.event === "trip_created" && famNotif?.nova_viagem?.enabled === false) {
        console.log(`[Webhook] Alerta de nova viagem desativado nas configurações para ${family.name}`);
        return { ok: false, message: "Alerta de nova viagem está desativado nas configurações." };
      }
      if (data.event === "trip_updated" && famNotif?.atualizacao_viagem?.enabled === false) {
        console.log(`[Webhook] Alerta de atualização de viagem desativado nas configurações para ${family.name}`);
        return { ok: false, message: "Alerta de atualização de viagem está desativado nas configurações." };
      }
      if (data.event === "daily_schedule" && famNotif?.programacao_do_dia?.enabled === false) {
        console.log(`[Webhook] Alerta de programação do dia desativado nas configurações para ${family.name}`);
        return { ok: false, message: "Alerta de programação do dia está desativado nas configurações." };
      }
      if (data.event === "trip_reminder" && famNotif?.lembrete_viagem?.enabled === false) {
        console.log(`[Webhook] Alerta de lembrete de viagem desativado nas configurações para ${family.name}`);
        return { ok: false, message: "Alerta de lembrete de viagem está desativado nas configurações." };
      }
      if (data.event === "trip_pdf_vespera" && famNotif?.roteiro_pdf_vespera?.enabled === false) {
        console.log(`[Webhook] Alerta de PDF do roteiro na véspera desativado para ${family.name}`);
        return { ok: false, message: "Alerta de PDF do roteiro (véspera) está desativado nas configurações." };
      }
      if (data.event === "checkin_reminder" && famNotif?.alerta_checkin?.enabled === false) {
        console.log(`[Webhook] Alerta de check-in (48h) desativado para ${family.name}`);
        return { ok: false, message: "Alerta de check-in (48h antes) está desativado nas configurações." };
      }

      // Se não houver notification_settings específico, valida a lista de eventos legada
      if (!famNotif) {
        const enabledEvents = family.webhook_events || ["trip_created"];
        const isManualTrigger =
          data.event === "trip_reminder" ||
          data.event === "daily_schedule" ||
          data.event === "trip_pdf_vespera" ||
          data.event === "checkin_reminder";
        if (!isManualTrigger && !enabledEvents.includes(data.event)) {
          console.log(`[Webhook] Evento ${data.event} não está habilitado para ${family.name}. Ativos:`, enabledEvents);
          return { ok: false, message: `O evento ${data.event} não está habilitado para envio.` };
        }
      }

      // 4. Busca os integrantes da família para compor os destinatários vinculados a esta viagem
      const { data: members, error: memErr } = await db
        .from("family_members")
        .select("user_id, role, all_trips_access, allowed_trip_ids")
        .eq("family_id", family.id);

      if (memErr) {
        console.error("[Webhook] Erro ao buscar membros da família:", memErr);
      }

      // Filtra apenas membros que possuem acesso a esta viagem (ou todos no caso de teste ou configuração geral)
      const onlyTripMembers = famNotif?.only_trip_members ?? true;
      const allowedMembers = (members || []).filter((m: any) => {
        if (!onlyTripMembers) return true; // todos os membros recebem se configurado
        if (!trip.id) return true; // evento de teste ou genérico
        if (m.role === "admin") return true; // admin sempre recebe
        if (m.all_trips_access !== false) return true; // acesso a todas as viagens
        const allowedIds: string[] = Array.isArray(m.allowed_trip_ids) ? m.allowed_trip_ids : [];
        return allowedIds.includes(trip.id);
      });

      const allowedUserIds = allowedMembers.map((m: any) => m.user_id);
      const { data: profiles, error: profErr } = allowedUserIds.length > 0
        ? await db.from("profiles").select("id, full_name, email, phone").in("id", allowedUserIds)
        : { data: [], error: null };

      if (profErr) {
        console.error("[Webhook] Erro ao buscar perfis dos membros:", profErr);
      }

      const recipients: WebhookRecipient[] = allowedMembers.map((m: any) => {
        const prof = (profiles || []).find((p: any) => p.id === m.user_id);
        return {
          name: prof?.full_name || "Membro da Família",
          email: prof?.email || undefined,
          phone: prof?.phone ? normalizeWhatsApp(prof.phone) : undefined,
        };
      });

      // 4. Se for programação do dia, busca as atividades da data correspondente
      let dailyActivities: WebhookActivityItem[] | undefined = undefined;
      const targetDate: string = data.targetDate || new Date().toISOString().split("T")[0] || "";

      if (data.event === "daily_schedule") {
        dailyActivities = await loadDailyActivitiesWithDocs(
          db,
          family.id,
          family.notification_settings as Record<string, unknown> | null,
          trip.id,
          targetDate,
        );
      }

      const { daysCount, daysLeft } = computeTripDaysMetrics(trip.start_date, trip.end_date);

      const tripData: WebhookTripData = {
        id: trip.id,
        title: trip.title,
        destination: trip.main_destination || undefined,
        start_date: trip.start_date,
        end_date: trip.end_date,
        category: trip.category || undefined,
        budget: trip.budget || undefined,
        days_count: daysCount,
      };

      const [destinationTip, weatherText, checkinItems] = await Promise.all([
        data.event === "trip_reminder"
          ? resolveReminderDestinationTip(db, family.id, tripData, daysLeft)
          : Promise.resolve(undefined),
        data.event === "daily_schedule"
          ? resolveDailyWeatherText(tripData, targetDate)
          : Promise.resolve(undefined),
        data.event === "checkin_reminder"
          ? loadCheckinReservationsInfo(db, trip.id, data.reservationIds)
          : Promise.resolve(undefined),
      ]);

      const appUrl = (process.env["SITE_URL"] || "https://viagens.gooses.cc").replace(/\/+$/, "");
      const tripPdfUrl =
        data.event === "trip_pdf_vespera" ? buildShortTripPdfUrl(appUrl, trip.id) : undefined;

      // Dados de controle para o n8n
      const control = getControlDataForEvent(data.event);

      const formattedMessage = buildTripWhatsAppMessage({
        event: data.event,
        trip: tripData,
        familyName: family.name,
        activities: dailyActivities,
        date: targetDate,
        daysLeft,
        destinationTip,
        weatherText,
        changeSummary: data.changeSummary,
        tripPdfUrl,
        checkinItems,
        notificationSettings: famNotif,
      });

      const payload: WebhookPayload = {
        event: data.event,
        message_type: control.type,
        control,
        timestamp: new Date().toISOString(),
        family: {
          id: family.id,
          name: family.name,
        },
        trip: tripData,
        recipients,
        daily_activities: dailyActivities,
        formatted_message: formattedMessage,
        whatsapp_message: formattedMessage,
        notification_settings: family.notification_settings,
        ...(data.event === "daily_schedule" ? { target_date: targetDate } : {}),
      };

      let whatsappOk = false;
      let whatsappStatus = 0;
      let whatsappMsg = "";

      if (whatsappActive && family.webhook_url) {
        console.log(`[WhatsApp] Enviando evento "${data.event}" via "${family.webhook_url}" para ${recipients.length} destinatário(s).`);

        const dispatchResult = await dispatchWhatsAppViaConfig({
          url: family.webhook_url.trim(),
          secret: family.webhook_secret,
          recipients,
          text: formattedMessage,
          fallbackPayload: payload,
          timeoutMs: 10000,
        });

        console.log(`[WhatsApp] Resultado (${dispatchResult.provider}, HTTP ${dispatchResult.status}):`, dispatchResult.message);
        whatsappOk = dispatchResult.ok;
        whatsappStatus = dispatchResult.status;
        whatsappMsg = dispatchResult.message;
      }

      let pushOk = false;
      let pushMsg = "";
      if (pushActive) {
        const pushRes = await sendPushToFamilyMembers({
          db,
          familyId: family.id,
          rawNotificationSettings: family.notification_settings,
          allowedUserIds,
          payload: buildPushNotificationPayload({
            event: data.event,
            tripId: trip.id,
            tripTitle: trip.title,
            destination: trip.main_destination || undefined,
            formattedMessage,
          }),
        });
        pushOk = pushRes.ok;
        pushMsg = pushRes.message;
        console.log(`[Push] Resultado:`, pushRes.message);
      }

      const combinedMsg = [whatsappMsg, pushMsg].filter(Boolean).join(" | ") || "Alerta processado.";
      return {
        ok: whatsappOk || pushOk,
        status: whatsappStatus || (pushOk ? 200 : 0),
        message: combinedMsg,
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Erro desconhecido";
      console.error("[WhatsApp] Exceção ao enviar alerta:", err);
      return { ok: false, message: `Falha no envio do alerta: ${msg}` };
    }
}

/**
 * Server function para disparar alerta de uma viagem cadastrada ou atualizada
 */
export const dispatchTripWebhook = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => DispatchWebhookSchema.parse(d))
  .handler(async ({ data, context }) => {
    return await executeTripAlertDispatch(context.supabase, data);
  });

const SimulateTripAlertSchema = z.object({
  tripId: z.string().uuid(),
  event: z.enum([
    "trip_created",
    "trip_updated",
    "trip_reminder",
    "daily_schedule",
    "trip_pdf_vespera",
    "checkin_reminder",
  ]),
  recipientUserIds: z.array(z.string().uuid()).min(1, "Selecione pelo menos um membro."),
  targetDate: z.string().optional(),
});

/**
 * Server function para simular o envio de um alerta específico de uma viagem
 * para os membros selecionados pelo usuário (ignora flags de ativação e histórico).
 */
export const simulateTripAlert = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => SimulateTripAlertSchema.parse(d))
  .handler(async ({ data, context }) => {
    try {
      const db = context.supabase;

      const { data: trip, error: tripErr } = await db
        .from("trips")
        .select("*")
        .eq("id", data.tripId)
        .maybeSingle();

      if (tripErr || !trip) {
        return { ok: false, message: `Viagem não encontrada: ${tripErr?.message || "Registro não localizado"}` };
      }

      const { data: family, error: famErr } = await db
        .from("families")
        .select("id, name, webhook_url, webhook_enabled, webhook_secret, notification_settings")
        .eq("id", trip.family_id)
        .maybeSingle();

      if (famErr || !family) {
        return { ok: false, message: `Família não encontrada: ${famErr?.message || "Registro não localizado"}` };
      }

      if (!family.webhook_enabled || !family.webhook_url?.trim()) {
        return {
          ok: false,
          message: "Configure e ative a Evolution API em Geral → Integrações antes de simular o envio.",
        };
      }

      const { data: famMembers } = await db
        .from("family_members")
        .select("user_id")
        .eq("family_id", family.id)
        .in("user_id", data.recipientUserIds);

      const allowedIds = (famMembers || []).map((m) => m.user_id);
      if (allowedIds.length === 0) {
        return { ok: false, message: "Nenhum dos destinatários selecionados pertence a esta família." };
      }

      const { data: profiles } = await db
        .from("profiles")
        .select("id, full_name, email, phone")
        .in("id", allowedIds);

      const recipients: WebhookRecipient[] = (profiles || []).map((p) => ({
        name: p.full_name || "Membro da Família",
        email: p.email || undefined,
        phone: p.phone ? normalizeWhatsApp(p.phone) : undefined,
      }));

      const targetDate = data.targetDate?.trim() || new Date().toISOString().split("T")[0] || "";
      let dailyActivities: WebhookActivityItem[] | undefined = undefined;

      if (data.event === "daily_schedule") {
        dailyActivities = await loadDailyActivitiesWithDocs(
          db,
          family.id,
          family.notification_settings as Record<string, unknown> | null,
          trip.id,
          targetDate,
        );
      }

      const { daysCount, daysLeft } = computeTripDaysMetrics(trip.start_date, trip.end_date);

      const tripData: WebhookTripData = {
        id: trip.id,
        title: trip.title,
        destination: trip.main_destination || undefined,
        start_date: trip.start_date,
        end_date: trip.end_date,
        category: trip.category || undefined,
        budget: trip.budget || undefined,
        days_count: daysCount,
      };

      const [destinationTip, weatherText, checkinItems] = await Promise.all([
        data.event === "trip_reminder"
          ? resolveReminderDestinationTip(db, family.id, tripData, daysLeft)
          : Promise.resolve(undefined),
        data.event === "daily_schedule"
          ? resolveDailyWeatherText(tripData, targetDate)
          : Promise.resolve(undefined),
        data.event === "checkin_reminder"
          ? loadCheckinReservationsInfo(db, trip.id)
          : Promise.resolve(undefined),
      ]);

      const appUrl = (process.env["SITE_URL"] || "https://viagens.gooses.cc").replace(/\/+$/, "");
      const tripPdfUrl =
        data.event === "trip_pdf_vespera" ? buildShortTripPdfUrl(appUrl, trip.id) : undefined;

      const famNotif = family.notification_settings as unknown as FamilyNotificationSettings | null;
      const control = getControlDataForEvent(data.event);
      const formattedMessage = buildTripWhatsAppMessage({
        event: data.event,
        trip: tripData,
        familyName: family.name,
        activities: dailyActivities,
        date: targetDate,
        daysLeft,
        destinationTip,
        weatherText,
        changeSummary: data.changeSummary,
        tripPdfUrl,
        checkinItems,
        notificationSettings: famNotif,
      });

      const payload: WebhookPayload = {
        event: data.event,
        message_type: control.type,
        control,
        timestamp: new Date().toISOString(),
        family: { id: family.id, name: family.name },
        trip: tripData,
        recipients,
        daily_activities: dailyActivities,
        formatted_message: formattedMessage,
        whatsapp_message: formattedMessage,
        ...(data.event === "daily_schedule" ? { target_date: targetDate } : {}),
      };

      const dispatchResult = await dispatchWhatsAppViaConfig({
        url: family.webhook_url.trim(),
        secret: family.webhook_secret,
        recipients,
        text: formattedMessage,
        fallbackPayload: payload,
        timeoutMs: 10000,
      });

      return {
        ok: dispatchResult.ok,
        status: dispatchResult.status,
        message: dispatchResult.message,
        previewText: formattedMessage,
        recipientsSent: recipients.filter((r) => Boolean(r.phone)).map((r) => r.name),
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Erro desconhecido";
      return { ok: false, message: `Falha ao simular envio: ${msg}` };
    }
  });
