import { describe, expect, it, vi, afterEach } from "vitest";
import {
  buildEvolutionSendTextUrl,
  dispatchWhatsAppViaConfig,
  formatEvolutionNumber,
  parseEvolutionEndpoint,
  personalizeWhatsAppText,
} from "./evolution";
import { buildTripWhatsAppMessage, getControlDataForEvent, type WebhookTripData } from "./webhook.functions";

describe("webhook.functions.ts", () => {
  const sampleTrip: WebhookTripData = {
    id: "trip-123",
    title: "Férias em Gramado ❄️",
    destination: "Gramado, RS",
    start_date: "2026-11-20",
    end_date: "2026-11-25",
    category: "Férias",
    budget: 3500.0,
    days_count: 6,
  };

  it("returns correct control data for each event type for n8n routing", () => {
    const createdCtrl = getControlDataForEvent("trip_created");
    expect(createdCtrl.type).toBe("nova_viagem");
    expect(createdCtrl.action).toBe("trip_created");
    expect(createdCtrl.description).toBe("Nova Viagem Cadastrada");

    const scheduleCtrl = getControlDataForEvent("daily_schedule");
    expect(scheduleCtrl.type).toBe("programacao_do_dia");
    expect(scheduleCtrl.action).toBe("daily_schedule");
    expect(scheduleCtrl.description).toBe("Programação do Dia");

    const reminderCtrl = getControlDataForEvent("trip_reminder");
    expect(reminderCtrl.type).toBe("lembrete_viagem");
    expect(reminderCtrl.action).toBe("trip_reminder");

    const updatedCtrl = getControlDataForEvent("trip_updated");
    expect(updatedCtrl.type).toBe("atualizacao_viagem");

    const testCtrl = getControlDataForEvent("test");
    expect(testCtrl.type).toBe("teste");
  });

  it("builds daily schedule message with formatted activities", () => {
    const msg = buildTripWhatsAppMessage({
      event: "daily_schedule",
      trip: sampleTrip,
      familyName: "Família Maluki",
      date: "2026-11-21",
      activities: [
        { time: "09:00", title: "Passeio Snowland", location: "Gramado" },
        { time: "14:30", title: "Almoço no Centro Colonial", location: "Canela" },
      ],
    });

    expect(msg).toContain("Programação do Dia");
    expect(msg).toContain("Férias em Gramado");
    expect(msg).toContain("Passeio Snowland");
    expect(msg).toContain("09:00");
    expect(msg).toContain("Almoço no Centro Colonial");
    expect(msg).toContain("21/11/2026");
  });

  it("builds friendly test message with sample data and WhatsApp emojis", () => {
    const msg = buildTripWhatsAppMessage({
      event: "test",
      trip: sampleTrip,
      familyName: "Família Maluki",
    });

    expect(msg).toContain("Teste de Integração");
    expect(msg).toContain("Família Maluki");
    expect(msg).toContain("Gramado, RS");
    expect(msg).toContain("Evolution API");
    expect(msg).toContain("WhatsApp");
  });

  it("builds new trip message with details, category and budget", () => {
    const msg = buildTripWhatsAppMessage({
      event: "trip_created",
      trip: sampleTrip,
      familyName: "Família Maluki",
    });

    expect(msg).toContain("Nova Viagem Planejada");
    expect(msg).toContain("Férias em Gramado");
    expect(msg).toContain("Gramado, RS");
    expect(msg).toContain("20/11/2026");
    expect(msg).toContain("R$ 3500.00");
  });

  it("builds trip reminder message with checklist alert", () => {
    const msg = buildTripWhatsAppMessage({
      event: "trip_reminder",
      trip: sampleTrip,
      familyName: "Família Maluki",
    });

    expect(msg).toContain("Lembrete de Viagem");
    expect(msg).toContain("A sua viagem está chegando");
    expect(msg).toContain("checklist");
  });

  it("builds trip reminder message with countdown and daily destination tip", () => {
    const msg = buildTripWhatsAppMessage({
      event: "trip_reminder",
      trip: sampleTrip,
      familyName: "Família Maluki",
      daysLeft: 5,
      destinationTip: "Leve casaco para o passeio no Lago Negro no fim da tarde.",
    });

    expect(msg).toContain("Faltam apenas *5 dias*");
    expect(msg).toContain("Dica de hoje sobre o destino");
    expect(msg).toContain("Lago Negro");
  });

  it("builds trip updated message with change summary", () => {
    const msg = buildTripWhatsAppMessage({
      event: "trip_updated",
      trip: sampleTrip,
      familyName: "Família Maluki",
      changeSummary: "Nova atividade: Lago Negro",
      notificationSettings: null,
    });

    expect(msg).toContain("Atualização de Viagem");
    expect(msg).toContain("foi atualizada");

    const customMsg = buildTripWhatsAppMessage({
      event: "trip_updated",
      trip: sampleTrip,
      familyName: "Família Maluki",
      changeSummary: "Nova atividade: Lago Negro",
      notificationSettings: {},
    });
    expect(customMsg).toContain("Nova atividade: Lago Negro");
  });

  it("validates recipient model with name, email and phone", () => {
    const sampleRecipient = {
      name: "Carlos Eduardo",
      email: "carlos@exemplo.com",
      phone: "+5511999998888",
    };

    expect(sampleRecipient.name).toBe("Carlos Eduardo");
    expect(sampleRecipient.email).toContain("@");
    expect(sampleRecipient.phone).toMatch(/^\+\d{12,13}$/);
  });

  it("parses and builds Evolution API sendText endpoints correctly", () => {
    const built = buildEvolutionSendTextUrl("https://evo.sauer.pro.br/", "Maluki Viagens");
    expect(built).toBe("https://evo.sauer.pro.br/message/sendText/Maluki%20Viagens");

    const parsed = parseEvolutionEndpoint(built);
    expect(parsed.isEvolution).toBe(true);
    expect(parsed.baseUrl).toBe("https://evo.sauer.pro.br");
    expect(parsed.instance).toBe("Maluki Viagens");

    const nonEvo = parseEvolutionEndpoint("https://outro-servico.com/hook");
    expect(nonEvo.isEvolution).toBe(false);
    expect(nonEvo.baseUrl).toBe("https://outro-servico.com/hook");
  });

  it("formats phone numbers for Evolution API without plus sign", () => {
    expect(formatEvolutionNumber("(31) 99999-8888")).toBe("5531999998888");
    expect(formatEvolutionNumber("+55 11 98765-4321")).toBe("5511987654321");
    expect(formatEvolutionNumber("")).toBe("");
  });

  describe("dispatchWhatsAppViaConfig (Evolution API)", () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("sends POST with apikey header and { number, text } deduplicating phones", async () => {
      const fetchMock = vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ key: { id: "msg-1" } }), { status: 201 }),
      );
      vi.stubGlobal("fetch", fetchMock);

      const res = await dispatchWhatsAppViaConfig({
        url: "https://evo.sauer.pro.br/message/sendText/maluki",
        secret: "minha-api-key",
        recipients: [
          { name: "Alice", phone: "(31) 99999-1111" },
          { name: "Alice Duplicada", phone: "+55 31 99999-1111" },
          { name: "Bob", phone: "11988882222" },
          { name: "Sem Numero" },
        ],
        text: "Alerta de teste",
      });

      expect(res.ok).toBe(true);
      expect(res.provider).toBe("evolution");
      expect(res.sentCount).toBe(2);
      expect(res.failedCount).toBe(0);
      expect(fetchMock).toHaveBeenCalledTimes(2);

      const [firstUrl, firstInit] = fetchMock.mock.calls[0];
      expect(firstUrl).toBe("https://evo.sauer.pro.br/message/sendText/maluki");
      expect(firstInit.method).toBe("POST");
      expect(firstInit.headers["apikey"]).toBe("minha-api-key");
      expect(JSON.parse(firstInit.body)).toEqual({
        number: "5531999991111",
        text: "Olá, *Alice*! 👋\n\nAlerta de teste",
      });

      const [, secondInit] = fetchMock.mock.calls[1];
      expect(JSON.parse(secondInit.body)).toEqual({
        number: "5511988882222",
        text: "Olá, *Bob*! 👋\n\nAlerta de teste",
      });
    });

    it("personalizeWhatsAppText avoids duplicating greetings when already present", () => {
      expect(personalizeWhatsAppText("Bom dia!", "Maria Clara")).toBe("Olá, *Maria*! 👋\n\nBom dia!");
      expect(personalizeWhatsAppText("Olá, Maria!\nTudo bem?", "Maria Clara")).toBe("Olá, Maria!\nTudo bem?");
      expect(personalizeWhatsAppText("Aviso geral", "Membro")).toBe("Aviso geral");
    });

    it("returns error when no recipient has a valid phone", async () => {
      const fetchMock = vi.fn();
      vi.stubGlobal("fetch", fetchMock);

      const res = await dispatchWhatsAppViaConfig({
        url: "https://evo.sauer.pro.br/message/sendText/maluki",
        secret: "minha-api-key",
        recipients: [{ name: "Sem Telefone" }],
        text: "Oi",
      });

      expect(res.ok).toBe(false);
      expect(res.status).toBe(400);
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });
});

