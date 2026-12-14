import { describe, expect, it } from "vitest";
import {
  mergeNotificationSettings,
  buildPersonalizedWhatsAppMessage,
  DEFAULT_NOTIFICATION_SETTINGS,
} from "./notification-settings";
import {
  buildShortDocUrl,
  buildShortTripPdfUrl,
  ensureShortDocLinks,
  generateShortCode,
  signShortDocToken,
  signShortTripPdfToken,
  verifyShortDocToken,
  verifyShortTripPdfToken,
} from "./short-doc-link";
import { formatDailyWeatherText } from "./weather";

describe("notification-settings", () => {
  it("mergeNotificationSettings handles undefined and null gracefully", () => {
    const res = mergeNotificationSettings(null);
    expect(res.general_channel).toBe("whatsapp");
    expect(res.only_trip_members).toBe(true);
    expect(res.nova_viagem.include_budget).toBe(true);
  });

  it("mergeNotificationSettings preserves customized values", () => {
    const res = mergeNotificationSettings({
      only_trip_members: false,
      nova_viagem: {
        ...DEFAULT_NOTIFICATION_SETTINGS.nova_viagem,
        custom_prefix: "🚨 Nova viagem adicionada!",
        include_budget: false,
      },
    });

    expect(res.only_trip_members).toBe(false);
    expect(res.nova_viagem.custom_prefix).toBe("🚨 Nova viagem adicionada!");
    expect(res.nova_viagem.include_budget).toBe(false);
    expect(res.nova_viagem.include_category).toBe(true);
  });

  it("buildPersonalizedWhatsAppMessage formats nova_viagem according to custom settings", () => {
    const settings = mergeNotificationSettings({
      nova_viagem: {
        ...DEFAULT_NOTIFICATION_SETTINGS.nova_viagem,
        custom_prefix: "🌴 *Bora viajar família!*",
        include_budget: false,
        include_category: true,
      },
    });

    const msg = buildPersonalizedWhatsAppMessage({
      event: "nova_viagem",
      settings,
      familyName: "Família Maluki",
      trip: {
        title: "Praia de Pipa",
        destination: "Tibau do Sul, RN",
        start_date: "2026-12-10",
        end_date: "2026-12-17",
        category: "Praia",
        budget: 5000,
      },
    });

    expect(msg).toContain("🌴 *Bora viajar família!*");
    expect(msg).toContain("Praia de Pipa");
    expect(msg).toContain("🏷️ *Tipo:* Praia");
    expect(msg).toContain("http://viagens.gooses.cc");
    expect(msg).not.toContain("Acesse o Maluki Viagens para planejar o roteiro juntos");
    expect(msg).not.toContain("💰 *Orçamento"); // excluded
  });

  it("buildPersonalizedWhatsAppMessage formats programacao_do_dia with times and notes", () => {
    const settings = mergeNotificationSettings({
      programacao_do_dia: {
        ...DEFAULT_NOTIFICATION_SETTINGS.programacao_do_dia,
        include_times: true,
        include_locations: true,
        include_notes: true,
      },
    });

    const msg = buildPersonalizedWhatsAppMessage({
      event: "programacao_do_dia",
      settings,
      familyName: "Família Maluki",
      trip: {
        title: "Férias em Roma",
        destination: "Roma, Itália",
        start_date: "2026-10-01",
        end_date: "2026-10-10",
      },
      activities: [
        {
          title: "Coliseu",
          time: "09:30",
          location: "Piazza del Colosseo",
          notes: "Ingressos comprados online",
          documents: [{ title: "Ingresso Coliseu", url: "http://viagens.gooses.cc/d/123?k=abc.def123456789" }],
        },
        {
          title: "Fórum Romano",
          time: "14:00",
        },
      ],
      date: "2026-10-02",
      weatherText: "☀️ *Previsão do tempo (Roma):* Ensolarado, 16°C a 25°C • chuva 10%.",
    });

    expect(msg).toContain("Coliseu");
    expect(msg).toContain("*09:30*");
    expect(msg).toContain("Piazza del Colosseo");
    expect(msg).toContain("Ingressos comprados online");
    expect(msg).toContain("📎 *Documentos das atividades:*");
    expect(msg).toContain("• Ingresso Coliseu (Coliseu): http://viagens.gooses.cc/d/123?k=abc.def123456789");
    expect(msg).toContain("https://viagens.gooses.cc");
    expect(msg.indexOf("📎 *Documentos das atividades:*")).toBeGreaterThan(msg.indexOf("Fórum Romano"));
    expect(msg.trimEnd().endsWith("☀️ *Previsão do tempo (Roma):* Ensolarado, 16°C a 25°C • chuva 10%.")).toBe(true);
  });

  it("formats daily weather text for WhatsApp messages", () => {
    const line = formatDailyWeatherText(
      {
        locationName: "Gramado",
        isForecast: true,
        summary: {
          avgMax: 21,
          avgMin: 11,
          mainCondition: "Parcialmente nublado",
          mainIcon: "CloudSun",
          rainProbabilityMax: 20,
          totalRainMm: 0,
          description: "",
        },
        days: [
          {
            date: "2026-12-09",
            maxTemp: 21.4,
            minTemp: 10.6,
            weatherCode: 2,
            condition: "Parcialmente nublado",
            iconName: "CloudSun",
            rainProbability: 20,
          },
        ],
      },
      "2026-12-09",
    );

    expect(line).toBe("⛅ *Previsão do tempo (Gramado):* Parcialmente nublado, 11°C a 21°C • chuva 20%.");
  });

  it("generates and verifies short signed document URLs", () => {
    const docId = "11111111-1111-1111-1111-111111111111";
    const now = 1_700_000_000_000;
    const token = signShortDocToken(docId, 3600, now);
    expect(verifyShortDocToken(docId, token, now + 1000)).toBe(true);
    expect(verifyShortDocToken(docId, token, now + 4_000_000)).toBe(false);
    expect(verifyShortDocToken("22222222-2222-2222-2222-222222222222", token, now + 1000)).toBe(false);

    const shortUrl = buildShortDocUrl("http://viagens.gooses.cc", docId);
    expect(shortUrl.startsWith(`http://viagens.gooses.cc/d/${docId}?k=`)).toBe(true);
    expect(shortUrl.length).toBeLessThan(95);

    const code = generateShortCode(7);
    expect(code).toMatch(/^[A-Za-z0-9]{7}$/);

    const nowSec = 1_700_000_000;
    const { entries, codeByDocId, changed } = ensureShortDocLinks(
      [{ code: "OLD1234", docId: "old", exp: nowSec - 10 }],
      [docId],
      7 * 24 * 3600,
      nowSec,
    );
    expect(changed).toBe(true);
    expect(entries).toHaveLength(1);
    expect(codeByDocId.get(docId)).toHaveLength(7);

    // Reaproveita código existente enquanto válido
    const reused = ensureShortDocLinks(entries, [docId], 7 * 24 * 3600, nowSec + 60);
    expect(reused.changed).toBe(false);
    expect(reused.codeByDocId.get(docId)).toBe(codeByDocId.get(docId));
  });

  it("buildPersonalizedWhatsAppMessage formats lembrete_viagem with days left and checklist warning", () => {
    const settings = mergeNotificationSettings({
      lembrete_viagem: {
        ...DEFAULT_NOTIFICATION_SETTINGS.lembrete_viagem,
        include_checklist_warning: true,
      },
    });

    const msg = buildPersonalizedWhatsAppMessage({
      event: "lembrete_viagem",
      settings,
      familyName: "Família Maluki",
      trip: {
        title: "Viagem Japão",
        destination: "Tóquio",
        start_date: "2026-11-20",
        end_date: "2026-12-05",
      },
      daysLeft: 5,
    });

    expect(msg).toContain("Faltam apenas *5 dias* para a viagem!");
    expect(msg).toContain("Tóquio");
    expect(msg).toContain("passaportes");
    expect(msg).toContain("https://viagens.gooses.cc");
  });

  it("signs and verifies short trip PDF download links", () => {
    const tripId = "11111111-2222-3333-4444-555555555555";
    const now = Date.now();
    const token = signShortTripPdfToken(tripId, 72 * 3600, now);

    expect(verifyShortTripPdfToken(tripId, token, now + 10_000)).toBe(true);
    expect(verifyShortTripPdfToken("other-trip", token, now + 10_000)).toBe(false);
    expect(verifyShortDocToken(tripId, token, now + 10_000)).toBe(false);
    expect(verifyShortTripPdfToken(tripId, token, now + 73 * 3600 * 1000)).toBe(false);

    const url = buildShortTripPdfUrl("https://viagens.gooses.cc/", tripId);
    expect(url).toMatch(new RegExp(`^https://viagens\\.gooses\\.cc/r/${tripId}\\?k=[a-z0-9]+\\.[a-f0-9]{12}$`));
  });

  it("formats roteiro_pdf_vespera and alerta_checkin messages with configurable options", () => {
    const settings = mergeNotificationSettings({
      roteiro_pdf_vespera: {
        ...DEFAULT_NOTIFICATION_SETTINGS.roteiro_pdf_vespera,
        enabled: true,
      },
      alerta_checkin: {
        ...DEFAULT_NOTIFICATION_SETTINGS.alerta_checkin,
        enabled: true,
        include_confirmation_code: true,
        include_provider: true,
        include_address: false,
        include_notes: true,
      },
    });

    const pdfMsg = buildPersonalizedWhatsAppMessage({
      event: "roteiro_pdf_vespera",
      settings,
      familyName: "Família Maluki",
      trip: {
        title: "Gramado em Família",
        destination: "Gramado, RS",
        start_date: "2026-12-20",
        end_date: "2026-12-24",
      },
      tripPdfUrl: "https://viagens.gooses.cc/r/abc?k=123.abcdef",
    });

    expect(pdfMsg).toContain("Baixar Roteiro PDF");
    expect(pdfMsg).toContain("https://viagens.gooses.cc/r/abc?k=123.abcdef");

    const checkinMsg = buildPersonalizedWhatsAppMessage({
      event: "alerta_checkin",
      settings,
      familyName: "Família Maluki",
      trip: {
        title: "Gramado em Família",
        destination: "Gramado, RS",
        start_date: "2026-12-20",
        end_date: "2026-12-24",
      },
      checkinItems: [
        {
          title: "Voo GRU -> POA",
          kindLabel: "Voo",
          provider: "LATAM",
          confirmationCode: "XYZ789",
          startsAtFormatted: "20/12/2026 09:00",
          address: "Terminal 2 GRU",
          notes: "Apresentar RG",
        },
      ],
    });

    expect(checkinMsg).toContain("Voo GRU -> POA");
    expect(checkinMsg).toContain("LATAM");
    expect(checkinMsg).toContain("XYZ789");
    expect(checkinMsg).toContain("Apresentar RG");
    expect(checkinMsg).not.toContain("Terminal 2 GRU"); // include_address = false
  });
});

