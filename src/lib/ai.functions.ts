import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { AI_IMPORT_KINDS, parseReservationExtractionJson, type AiImportKind } from "@/lib/flight-ocr";
import { parseConversationTripPlan } from "@/lib/conversation-plan";

const Input = z.object({
  messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(4000) })).min(1).max(30),
  tripId: z.string().uuid().optional(),
});

const TestInput = z.object({
  provider: z.enum(["deepseek", "openai", "gemini"]),
  apiKey: z.string().min(10).max(300),
});

const GEMINI_MODEL = "gemini-2.5-flash";

async function callGeminiGenerateContent(params: {
  apiKey: string;
  systemInstruction?: string;
  parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>;
  maxOutputTokens?: number;
  timeoutMs?: number;
}): Promise<{ ok: true; text: string } | { ok: false; status: number; message: string }> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(params.apiKey.trim())}`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...(params.systemInstruction
        ? { systemInstruction: { parts: [{ text: params.systemInstruction }] } }
        : {}),
      contents: [{ role: "user", parts: params.parts }],
      generationConfig: {
        maxOutputTokens: params.maxOutputTokens ?? 800,
      },
    }),
    signal: AbortSignal.timeout(params.timeoutMs ?? 30000),
  });

  if (!res.ok) {
    if (res.status === 400 || res.status === 401 || res.status === 403) {
      return { ok: false, status: res.status, message: `Chave Gemini inválida ou sem permissão (código ${res.status}).` };
    }
    if (res.status === 429) {
      return { ok: false, status: res.status, message: "Limite gratuito do Gemini atingido no momento (código 429). Tente novamente em instantes." };
    }
    return { ok: false, status: res.status, message: `Erro ao conectar com Google Gemini (status ${res.status}).` };
  }

  const json = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("").trim() || "";
  return { ok: true, text };
}

export const testAiConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => TestInput.parse(d))
  .handler(async ({ data }) => {
    try {
      if (data.provider === "gemini") {
        const g = await callGeminiGenerateContent({
          apiKey: data.apiKey,
          parts: [{ text: "Responda apenas: ok" }],
          maxOutputTokens: 10,
          timeoutMs: 15000,
        });
        if (!g.ok) return { ok: false, message: g.message };
        return { ok: true, message: "Conexão com Google Gemini testada com sucesso!" };
      }

      const endpoint = data.provider === "deepseek"
        ? "https://api.deepseek.com/chat/completions"
        : "https://api.openai.com/v1/chat/completions";
      const model = data.provider === "deepseek" ? "deepseek-chat" : "gpt-4o-mini";

      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${data.apiKey.trim()}`,
        },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: "ping" }],
          max_tokens: 5,
        }),
        signal: AbortSignal.timeout(15000),
      });

      if (!res.ok) {
        if (res.status === 401) return { ok: false, message: "Chave inválida ou não autorizada (código 401)." };
        if (res.status === 402) return { ok: false, message: "Saldo insuficiente na conta da IA (código 402)." };
        if (res.status === 429) return { ok: false, message: "Limite de requisições excedido no provedor (código 429)." };
        return { ok: false, message: `Erro ao conectar com ${data.provider} (status ${res.status}).` };
      }

      return { ok: true, message: `Conexão com ${data.provider === "deepseek" ? "DeepSeek" : "OpenAI"} testada com sucesso!` };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Tempo limite de conexão esgotado.";
      return { ok: false, message: `Falha na conexão: ${msg}` };
    }
  });

type FamilyAiRow = {
  deepseek_api_key?: string | null;
  openai_api_key?: string | null;
  ai_provider?: string | null;
  notification_settings?: { gemini_api_key?: string | null } | null;
};

function resolveAiConfigFromFamilyRow(familyAi: FamilyAiRow | null) {
  const preferredProvider = familyAi?.ai_provider || "deepseek";
  const familyDeepseek = familyAi?.deepseek_api_key?.trim() || undefined;
  const familyOpenai = familyAi?.openai_api_key?.trim() || undefined;
  const familyGemini =
    typeof familyAi?.notification_settings?.gemini_api_key === "string"
      ? familyAi.notification_settings.gemini_api_key.trim() || undefined
      : undefined;
  const envDeepseek = process.env["DEEPSEEK_API_KEY"]?.trim() || undefined;
  const envOpenai = process.env["OPENAI_API_KEY"]?.trim() || undefined;
  const envGemini = process.env["GEMINI_API_KEY"]?.trim() || undefined;
  const gatewayKey = process.env["LOVABLE_API_KEY"]?.trim() || undefined;
  const connectionKey = process.env["UDC_DEEPSEEK_API_KEY"]?.trim() || undefined;

  const geminiKey = familyGemini || envGemini;
  let activeKey: string | undefined;
  let activeProvider: "deepseek" | "openai" | "gemini" = "deepseek";

  if (preferredProvider === "gemini" && geminiKey) {
    activeKey = geminiKey;
    activeProvider = "gemini";
  } else if (preferredProvider === "openai" && (familyOpenai || envOpenai)) {
    activeKey = familyOpenai || envOpenai;
    activeProvider = "openai";
  } else if (familyDeepseek || envDeepseek) {
    activeKey = familyDeepseek || envDeepseek;
    activeProvider = "deepseek";
  } else if (geminiKey) {
    activeKey = geminiKey;
    activeProvider = "gemini";
  } else if (familyOpenai || envOpenai) {
    activeKey = familyOpenai || envOpenai;
    activeProvider = "openai";
  }

  return { activeKey, activeProvider, geminiKey, gatewayKey, connectionKey };
}

function buildAiRequestTarget(cfg: ReturnType<typeof resolveAiConfigFromFamilyRow>) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };

  if (cfg.activeKey) {
    if (cfg.activeProvider === "gemini") {
      headers["Authorization"] = `Bearer ${cfg.activeKey}`;
      return {
        endpoint: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
        model: GEMINI_MODEL,
        headers,
      };
    }
    if (cfg.activeProvider === "openai") {
      headers["Authorization"] = `Bearer ${cfg.activeKey}`;
      return { endpoint: "https://api.openai.com/v1/chat/completions", model: "gpt-4o-mini", headers };
    }
    headers["Authorization"] = `Bearer ${cfg.activeKey}`;
    return { endpoint: "https://api.deepseek.com/chat/completions", model: "deepseek-chat", headers };
  }

  headers["Authorization"] = `Bearer ${cfg.gatewayKey}`;
  headers["X-Connection-Api-Key"] = cfg.connectionKey!;
  return {
    endpoint: "https://connector-gateway.lovable.dev/udc_deepseek/chat/completions",
    model: "deepseek-flash",
    headers,
  };
}

async function getActiveAiConfig(context: { userId: string; supabase: any }) {
  let familyAi: FamilyAiRow | null = null;
  try {
    const { data: mems } = await context.supabase
      .from("family_members")
      .select("family_id, families(deepseek_api_key, openai_api_key, ai_provider, notification_settings)")
      .eq("user_id", context.userId)
      .order("joined_at", { ascending: false })
      .limit(1);
    const fam = mems?.[0]?.families as FamilyAiRow | undefined;
    if (fam) familyAi = fam;
  } catch {
    // Ignora se não encontrar
  }

  return resolveAiConfigFromFamilyRow(familyAi);
}

export const askAssistant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => Input.parse(d))
  .handler(async ({ data, context }) => {
    const cfg = await getActiveAiConfig(context);
    const { activeKey, activeProvider, gatewayKey, connectionKey } = cfg;

    let tripInfo: { title: string; main_destination: string | null; start_date: string; end_date: string; budget: number | null; description: string | null } | null = null;
    let tripContext = "Nenhuma viagem selecionada.";
    if (data.tripId) {
      const { data: trip } = await context.supabase.from("trips").select("title, main_destination, start_date, end_date, budget, description").eq("id", data.tripId).maybeSingle();
      const { data: acts } = await context.supabase.from("activities").select("title, date, time, location").eq("trip_id", data.tripId).limit(60);
      if (trip) {
        tripInfo = trip;
        tripContext = `Viagem: ${JSON.stringify(trip)}. Atividades já planejadas: ${JSON.stringify(acts ?? [])}`;
      }
    }

    if (!activeKey && (!gatewayKey || !connectionKey)) {
      if (tripInfo) {
        return {
          reply: `Para respostas automáticas com IA, adicione sua chave do **Google Gemini (Gratuito)**, **DeepSeek** ou **OpenAI** no menu **Outros > Geral > IA**.\n\n` +
            `**Contexto da Viagem Atual (${tripInfo.title}):**\n` +
            `- **Destino:** ${tripInfo.main_destination || "Não informado"}\n` +
            `- **Período:** ${tripInfo.start_date} a ${tripInfo.end_date}\n` +
            (tripInfo.budget ? `- **Orçamento:** R$ ${tripInfo.budget}\n` : "") +
            `\nVocê pode planejar e ver os detalhes desta viagem diretamente nas abas de Roteiro, Reservas, Gastos e Checklist!`,
        };
      }
      return {
        reply: "Para ativar o assistente inteligente, adicione a chave do **Google Gemini (Gratuito)**, **DeepSeek** ou **OpenAI** no menu **Outros > Geral > IA**.",
      };
    }

    try {
      const instructions =
        "Você é o assistente de viagens da família no app Maluki Viagens. Responda em português do Brasil, de forma calorosa e objetiva, com markdown simples (títulos curtos, listas). Para roteiros, organize por dia com horários sugeridos e estimativas de gastos em moeda local e/ou R$. Considere crianças e ritmo familiar quando fizer sentido. Contexto: " +
        tripContext;

      if (activeProvider === "gemini" && activeKey) {
        const conversationText = data.messages
          .map((m) => `${m.role === "user" ? "Usuário" : "Assistente"}: ${m.content}`)
          .join("\n\n");
        const g = await callGeminiGenerateContent({
          apiKey: activeKey,
          systemInstruction: instructions,
          parts: [{ text: conversationText }],
          maxOutputTokens: 3000,
          timeoutMs: 55000,
        });
        if (!g.ok) return { reply: g.message };
        return { reply: g.text || "Não consegui gerar uma resposta agora. Tente reformular." };
      }

      const { endpoint, model, headers } = buildAiRequestTarget(cfg);

      const response = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model,
          messages: [{ role: "system", content: instructions }, ...data.messages],
          stream: false,
          max_tokens: 3000,
        }),
        signal: AbortSignal.timeout(55000),
      });
      if (!response.ok) {
        const body = await response.text();
        const safeBody = body.split(activeKey || gatewayKey || "").join("[redacted]").replace(/sk-[a-zA-Z0-9_-]+/g, "[redacted]");
        console.error("AI assistant request failed", response.status, safeBody);
        if (response.status === 401) return { reply: "A chave da API de IA não é válida ou expirou. Verifique as configurações em Outros > Geral > IA." };
        if (response.status === 402) return { reply: "O saldo da conta de IA acabou. Adicione créditos para continuar." };
        if (response.status === 429) return { reply: "Muitas requisições enviadas ao provedor de IA. Aguarde um momento e tente novamente." };
        return { reply: `Não foi possível consultar a IA (código ${response.status}). Tente novamente em instantes.` };
      }
      const res = await response.json() as { choices?: { message?: { content?: string } }[] };
      const text = res.choices?.[0]?.message?.content?.trim();
      return { reply: text || "Não consegui gerar uma resposta agora. Tente reformular." };
    } catch (err: unknown) {
      console.error("AI assistant request error:", err);
      return { reply: "O assistente está indisponível no momento. Tente novamente em instantes." };
    }
  });

const SuggestAiInput = z.object({
  tripId: z.string().uuid(),
  customTheme: z.string().max(200).optional(),
});

export const generateItinerarySuggestionsAi = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => SuggestAiInput.parse(d))
  .handler(async ({ data, context }) => {
    const cfg = await getActiveAiConfig(context);
    const { activeKey, activeProvider, gatewayKey, connectionKey } = cfg;

    if (!activeKey && (!gatewayKey || !connectionKey)) {
      return {
        ok: false as const,
        error: "NO_KEY" as const,
        message: "Para gerar sugestões com IA, adicione sua chave de API (Gemini, DeepSeek ou OpenAI) em Outros > Geral > IA.",
      };
    }

    const { data: trip } = await context.supabase
      .from("trips")
      .select("title, main_destination, start_date, end_date, budget, description, category")
      .eq("id", data.tripId)
      .maybeSingle();

    if (!trip) {
      return { ok: false as const, error: "NOT_FOUND" as const, message: "Viagem não encontrada." };
    }

    const prompt = `Gere entre 6 e 8 atividades recomendadas e passeios para a viagem:
Destino: ${trip.main_destination || trip.title}
Título: ${trip.title}
Categoria: ${trip.category || "férias"}
Datas: ${trip.start_date} a ${trip.end_date}
${data.customTheme ? `Foco solicitado pelo usuário: ${data.customTheme}` : ""}

Responda ESTRITAMENTE em formato JSON (um array de objetos válido), sem blocos de texto antes ou depois, seguindo este formato:
[
  {
    "title": "Nome da Atração ou Passeio",
    "category": "passeio",
    "location": "Bairro ou Endereço com Cidade",
    "time": "09:30",
    "estimated_cost": 50,
    "notes": "Dica prática e breve descrição do que fazer.",
    "dayOffset": 0
  }
]
Categorias permitidas para "category": "imperdivel", "passeio", "gastronomia", "cultura", "natureza", "criancas".
"dayOffset" deve ser um número inteiro (0 = primeiro dia, 1 = segundo dia, etc.).`;

    try {
      let rawText = "";
      if (activeProvider === "gemini" && activeKey) {
        const g = await callGeminiGenerateContent({
          apiKey: activeKey,
          systemInstruction:
            "Você é um assistente especialista em viagens da família Maluki. Responda apenas com o JSON puro solicitado.",
          parts: [{ text: prompt }],
          maxOutputTokens: 2000,
          timeoutMs: 45000,
        });
        if (!g.ok) {
          return { ok: false as const, error: "API_ERROR" as const, message: g.message };
        }
        rawText = g.text;
      } else {
        const { endpoint, model, headers } = buildAiRequestTarget(cfg);
        const response = await fetch(endpoint, {
          method: "POST",
          headers,
          body: JSON.stringify({
            model,
            messages: [
              {
                role: "system",
                content: "Você é um assistente especialista em viagens da família Maluki. Responda apenas com o JSON puro solicitado.",
              },
              { role: "user", content: prompt },
            ],
          }),
          signal: AbortSignal.timeout(45000),
        });

        if (!response.ok) {
          return { ok: false as const, error: "API_ERROR" as const, message: `Erro no provedor de IA (código ${response.status}).` };
        }

        const res = (await response.json()) as { choices?: { message?: { content?: string } }[] };
        rawText = res.choices?.[0]?.message?.content?.trim() || "";
      }

      // Extrai JSON mesmo se envolto com markdown
      const jsonMatch = rawText.match(/\[[\s\S]*\]/);
      if (!jsonMatch) {
        return { ok: false as const, error: "PARSE_ERROR" as const, message: "A IA não retornou o formato esperado." };
      }

      const parsed = JSON.parse(jsonMatch[0]) as Array<{
        title: string;
        category?: string;
        location?: string;
        time?: string;
        estimated_cost?: number;
        notes?: string;
        dayOffset?: number;
      }>;

      return { ok: true as const, suggestions: parsed };
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Tempo limite esgotado";
      return { ok: false as const, error: "TIMEOUT" as const, message: `Falha ao consultar IA: ${msg}` };
    }
  });

const StructurePlanInput = z.object({
  messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(6000) })).min(1).max(30),
  tripId: z.string().uuid().optional(),
});

export const structureConversationIntoTripPlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => StructurePlanInput.parse(d))
  .handler(async ({ data, context }) => {
    const cfg = await getActiveAiConfig(context);
    const { activeKey, activeProvider, gatewayKey, connectionKey } = cfg;

    if (!activeKey && (!gatewayKey || !connectionKey)) {
      return {
        ok: false as const,
        error: "NO_KEY" as const,
        message: "Configure sua chave de API em Outros > Geral > IA para estruturar o plano.",
      };
    }

    let tripCtx = "Nenhuma viagem específica vinculada ainda.";
    if (data.tripId) {
      const { data: trip } = await context.supabase
        .from("trips")
        .select("title, main_destination, start_date, end_date, category")
        .eq("id", data.tripId)
        .maybeSingle();
      if (trip) {
        tripCtx = `Viagem atual: "${trip.title}" | Destino: ${trip.main_destination || trip.title} | Período: ${trip.start_date} até ${trip.end_date} | Tipo: ${trip.category}`;
      }
    }

    const transcript = data.messages
      .map((m) => `${m.role === "user" ? "Usuário" : "Assistente"}: ${m.content}`)
      .join("\n\n");

    const prompt = `Analise a conversa abaixo sobre planejamento de viagem e estruture um plano prático para ser salvo no sistema.
${tripCtx}

Conversa:
${transcript}

Responda ESTRITAMENTE em formato JSON válido (sem markdown ou texto fora do JSON), seguindo exatamente esta estrutura:
{
  "summary": "Resumo objetivo do que foi decidido ou recomendado na conversa (2 a 4 linhas).",
  "suggestedTrip": {
    "title": "Nome sugerido para a viagem caso o usuário queira criar uma nova",
    "destination": "Cidade/País principal discutido",
    "suggestedDays": 4
  },
  "activities": [
    {
      "title": "Nome do passeio, restaurante ou atividade",
      "dayOffset": 0,
      "time": "09:30",
      "location": "Local ou bairro com cidade",
      "estimated_cost": 0,
      "notes": "Dica prática citada na conversa"
    }
  ],
  "checklistItems": [
    {
      "title": "Item prático ou documento citado (ex: Seguro viagem, Passaporte, Adaptador)",
      "kind": "antes_viagem"
    }
  ],
  "generalNotes": "Observações gerais, recomendações de logística, clima ou transporte citadas."
}

Regras:
- "dayOffset": inteiro >= 0 (0 = Dia 1, 1 = Dia 2...) quando houver ordem de dias; use null se for apenas uma ideia solta sem dia definido.
- "time": formato "HH:MM" ou null se não houver horário.
- "kind" em checklistItems deve ser um de: "antes_viagem", "documentos_dinheiro", "eletronicos", "mala_roupas", "higiene", "saude", "casa", "dia_viagem".`;

    try {
      let rawText = "";
      if (activeProvider === "gemini" && activeKey) {
        const g = await callGeminiGenerateContent({
          apiKey: activeKey,
          systemInstruction:
            "Você é um organizador especialista do Maluki Viagens. Extraia planos estruturados em JSON puro.",
          parts: [{ text: prompt }],
          maxOutputTokens: 2500,
          timeoutMs: 45000,
        });
        if (!g.ok) {
          return { ok: false as const, error: "API_ERROR" as const, message: g.message };
        }
        rawText = g.text;
      } else {
        const { endpoint, model, headers } = buildAiRequestTarget(cfg);
        const response = await fetch(endpoint, {
          method: "POST",
          headers,
          body: JSON.stringify({
            model,
            messages: [
              {
                role: "system",
                content: "Você é um organizador especialista do Maluki Viagens. Extraia planos estruturados em JSON puro.",
              },
              { role: "user", content: prompt },
            ],
          }),
          signal: AbortSignal.timeout(45000),
        });

        if (!response.ok) {
          return {
            ok: false as const,
            error: "API_ERROR" as const,
            message: `Erro no provedor de IA (código ${response.status}).`,
          };
        }

        const res = (await response.json()) as { choices?: { message?: { content?: string } }[] };
        rawText = res.choices?.[0]?.message?.content?.trim() || "";
      }

      const plan = parseConversationTripPlan(rawText);
      return { ok: true as const, plan };
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Erro ao estruturar plano";
      return { ok: false as const, error: "PARSE_ERROR" as const, message: `Não foi possível estruturar o plano: ${msg}` };
    }
  });

const ExtractReservationInput = z.object({
  kind: z.enum(AI_IMPORT_KINDS).default("voo"),
  fileName: z.string().min(1).max(200),
  text: z.string().max(25000).optional(),
  imageDataUrl: z.string().max(8_000_000).optional(),
  inlineData: z
    .object({
      mimeType: z.string().min(1).max(100),
      data: z.string().min(1).max(14_000_000),
    })
    .optional(),
  tripYear: z.string().max(10).optional(),
});

const RESERVATION_EXTRACTION_PROMPTS: Record<AiImportKind, { docLabel: string; jsonShape: string }> = {
  voo: {
    docLabel: "bilhetes e confirmações de voo",
    jsonShape: `{"title":"Origem → Destino · Número do voo","provider":"Companhia aérea","confirmation_code":"Localizador","starts_at":"YYYY-MM-DDTHH:mm partida","ends_at":"YYYY-MM-DDTHH:mm chegada/volta","address":"","cost":"Valor numérico"}`,
  },
  hospedagem: {
    docLabel: "reservas e vouchers de hospedagem/hotel",
    jsonShape: `{"title":"Nome do hotel/pousada","provider":"","confirmation_code":"","starts_at":"YYYY-MM-DDTHH:mm check-in (padrão 14:00)","ends_at":"YYYY-MM-DDTHH:mm check-out (padrão 12:00)","address":"Endereço completo","cost":"Valor numérico"}`,
  },
  carro: {
    docLabel: "reservas e vouchers de aluguel de carro",
    jsonShape: `{"title":"Modelo/categoria do veículo","provider":"Locadora","confirmation_code":"Número da reserva","starts_at":"YYYY-MM-DDTHH:mm retirada","ends_at":"YYYY-MM-DDTHH:mm devolução","address":"Local de retirada","cost":"Valor numérico"}`,
  },
  onibus: {
    docLabel: "passagens de ônibus ou trem",
    jsonShape: `{"title":"Origem → Destino","provider":"Empresa de transporte","confirmation_code":"Código do bilhete","starts_at":"YYYY-MM-DDTHH:mm embarque","ends_at":"YYYY-MM-DDTHH:mm chegada","address":"Local/rodoviária/estação de embarque","cost":"Valor numérico"}`,
  },
  restaurante: {
    docLabel: "reservas ou cardápios/endereços de restaurante",
    jsonShape: `{"title":"Nome do restaurante","provider":"","confirmation_code":"","starts_at":"YYYY-MM-DDTHH:mm da reserva","ends_at":"","address":"Endereço do restaurante","cost":"Valor estimado ou reserva"}`,
  },
  ingresso: {
    docLabel: "ingressos de passeios, parques, museus ou shows",
    jsonShape: `{"title":"Nome do evento ou atração","provider":"","confirmation_code":"Código do ingresso","starts_at":"YYYY-MM-DDTHH:mm","ends_at":"","address":"Local/endereço do evento","cost":"Valor numérico"}`,
  },
  seguro: {
    docLabel: "apólices de seguro-viagem",
    jsonShape: `{"title":"Nome do plano/seguro","provider":"Seguradora","confirmation_code":"Número da apólice","starts_at":"YYYY-MM-DDTHH:mm início cobertura","ends_at":"YYYY-MM-DDTHH:mm fim cobertura","address":"","cost":"Valor numérico"}`,
  },
  atividade: {
    docLabel: "roteiros, passeios ou trajetos de viagem",
    jsonShape: `{"title":"Título do passeio ou rota","date":"YYYY-MM-DD (se houver)","time":"HH:mm (se houver)","location":"Local/endereço","origin":"Origem (se for um trajeto/rota)","destination":"Destino (se for um trajeto/rota)","cost":"Custo numérico","notes":"Resumo ou dicas úteis"}`,
  },
  gasto: {
    docLabel: "recibos, notas fiscais ou comprovantes de pagamento",
    jsonShape: `{"description":"Descrição curta do gasto","category":"Uma entre: hospedagem, transporte, alimentacao, passeios, compras, seguro, outros","amount":"Valor total numérico","paid_by":"Nome do pagador (se constar)"}`,
  },
  checklist: {
    docLabel: "listas de viagem ou recomendações do que levar",
    jsonShape: `{"title":"Item principal para o checklist","category":"Uma entre: antes_viagem, documentos_dinheiro, eletronicos, mala_roupas, higiene, saude, casa, dia_viagem","owner_name":"Responsável (se constar)"}`,
  },
  documento: {
    docLabel: "documentos pessoais, passaportes, vistos, vacinas ou vouchers",
    jsonShape: `{"doc_kind":"Um entre: passaporte, rg_cnh, visto, vacina, seguro, voucher, outros"}`,
  },
  emergencia: {
    docLabel: "cartões de contato, apólices ou informações de emergência",
    jsonShape: `{"name":"Nome do contato/instituição","phone":"Telefone com DDI/DDD","notes":"Observação (ex: 24h, endereço)"}`,
  },
};

export const extractReservationFromDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => ExtractReservationInput.parse(d))
  .handler(async ({ data, context }) => {
    const cfg = await getActiveAiConfig(context);
    if (!cfg.activeKey && (!cfg.gatewayKey || !cfg.connectionKey)) {
      return {
        ok: false as const,
        message: "Configure uma chave de IA em Outros > Geral > IA para ler documentos automaticamente.",
      };
    }

    const hasText = Boolean(data.text?.trim());
    const hasInline = Boolean(data.inlineData?.data);
    const hasImage = Boolean(data.imageDataUrl?.trim());
    if (!hasText && !hasInline && !hasImage) {
      return {
        ok: false as const,
        message: "Não foi possível extrair conteúdo legível deste arquivo.",
      };
    }

    const spec = RESERVATION_EXTRACTION_PROMPTS[data.kind];
    const yearHint = data.tripYear ? `Ano de referência da viagem: ${data.tripYear}.` : "";
    const systemPrompt =
      `Você extrai dados de ${spec.docLabel} para o app Maluki Viagens. Responda APENAS com um objeto JSON válido (sem explicações).`;
    const userInstructions =
      `Extraia os dados do documento "${data.fileName}". ${yearHint}\n` +
      `Retorne EXATAMENTE este JSON:\n${spec.jsonShape}`;

    try {
      // Caminho principal para PDFs (com ou sem imagens) e fotos: Google Gemini na nuvem (gratuito)
      if (cfg.geminiKey && hasInline) {
        const g = await callGeminiGenerateContent({
          apiKey: cfg.geminiKey,
          systemInstruction: systemPrompt,
          parts: [
            { text: userInstructions },
            { inlineData: { mimeType: data.inlineData!.mimeType, data: data.inlineData!.data } },
          ],
          maxOutputTokens: 600,
          timeoutMs: 35000,
        });
        if (!g.ok) {
          return { ok: false as const, message: g.message };
        }
        const extracted = parseReservationExtractionJson(g.text);
        if (!extracted) {
          return {
            ok: false as const,
            message: "O Gemini não conseguiu identificar os dados neste documento.",
          };
        }
        return { ok: true as const, data: extracted };
      }

      if (!hasText) {
        return {
          ok: false as const,
          message: "Para ler imagens e PDFs escaneados/com imagens na nuvem, configure sua chave gratuita do Google Gemini em Outros > Geral > IA.",
        };
      }

      const { endpoint, model, headers } = buildAiRequestTarget(cfg);
      const userContent = `${userInstructions}\n\nTexto extraído do documento:\n${data.text!.slice(0, 18000)}`;

      const response = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userContent },
          ],
          stream: false,
          max_tokens: 500,
        }),
        signal: AbortSignal.timeout(30000),
      });

      if (!response.ok) {
        return {
          ok: false as const,
          message: `Falha ao consultar a IA (status ${response.status}).`,
        };
      }

      const res = (await response.json()) as { choices?: { message?: { content?: string } }[] };
      const rawText = res.choices?.[0]?.message?.content?.trim() || "";
      const extracted = parseReservationExtractionJson(rawText);
      if (!extracted) {
        return {
          ok: false as const,
          message: "A IA não conseguiu identificar os dados neste documento.",
        };
      }

      return { ok: true as const, data: extracted };
    } catch (err: unknown) {
      return {
        ok: false as const,
        message: err instanceof Error ? err.message : "Tempo limite ao ler documento.",
      };
    }
  });

export interface ReminderActivityInput {
  title: string;
  date?: string | null;
  time?: string | null;
  location?: string | null;
  notes?: string | null;
}

export const REMINDER_TIP_TOPICS = [
  {
    id: "clima",
    label: "Clima e o que vestir",
    instruction: "Foque no clima típico do destino nessa época e no que vestir ou levar na mochila (casaco, capa, protetor, calçado).",
  },
  {
    id: "gastronomia",
    label: "Gastronomia e sabores locais",
    instruction: "Sugira uma experiência gastronômica, café colonial, prato típico ou parada gostosa perto desse passeio.",
  },
  {
    id: "horarios",
    label: "Melhor horário e fluxo",
    instruction: "Indique o melhor período do dia (manhã cedo, fim de tarde) para aproveitar com menos fila e melhor luz.",
  },
  {
    id: "logistica",
    label: "Deslocamento e estacionamento",
    instruction: "Dê uma dica prática de transporte, aplicativo, trânsito ou estacionamento para chegar tranquilo até lá.",
  },
  {
    id: "fotos",
    label: "Ângulo especial e memória",
    instruction: "Destaque um detalhe visual, mirante ou momento especial para render ótimas fotos em família.",
  },
  {
    id: "familia",
    label: "Conforto para a família",
    instruction: "Dê uma dica pensando em ritmo leve com a família, pausas, banheiro, acessibilidade ou lanche.",
  },
  {
    id: "economia",
    label: "Economia e planejamento",
    instruction: "Dê uma dica inteligente sobre combos, compra antecipada, meia-entrada ou como evitar gastos extras no local.",
  },
  {
    id: "curiosidade",
    label: "Curiosidade ou achado próximo",
    instruction: "Compartilhe uma curiosidade local ou um cantinho pouco óbvio nos arredores para encaixar antes ou depois.",
  },
] as const;

export function pickReminderTipFocus(params: {
  activities?: ReminderActivityInput[] | undefined;
  daysLeft?: number | undefined;
  seed?: number | undefined;
}) {
  const acts = (params.activities || []).filter((a) => a.title?.trim());
  const base =
    params.seed !== undefined
      ? Math.abs(params.seed)
      : Math.abs((params.daysLeft ?? 0) * 7 + Math.floor(Date.now() / 1000));

  const topic = REMINDER_TIP_TOPICS[base % REMINDER_TIP_TOPICS.length]!;
  const activity = acts.length > 0 ? acts[base % acts.length]! : undefined;
  return { topic, activity };
}

/** Deterministic fallback tip when AI is unavailable, rotating across topics and activities. */
export function buildFallbackDestinationTip(params: {
  destination?: string | null | undefined;
  title: string;
  activities?: ReminderActivityInput[] | undefined;
  daysLeft?: number | undefined;
  seed?: number | undefined;
}): string {
  const dest = params.destination?.trim() || params.title;
  const { topic, activity } = pickReminderTipFocus({
    activities: params.activities,
    daysLeft: params.daysLeft,
    seed: params.seed ?? (params.daysLeft !== undefined ? Math.abs(params.daysLeft) : 0),
  });

  if (!activity) {
    return `Dica (${topic.label}) para ${dest}: ${topic.instruction}`;
  }

  const loc = activity.location?.trim() ? ` (${activity.location.trim()})` : "";
  switch (topic.id) {
    case "clima":
      return `Sobre *${activity.title}*${loc} em ${dest}: cheque a previsão do tempo antes de sair e leve camadas extras de roupa para mudanças de temperatura.`;
    case "gastronomia":
      return `Ao visitar *${activity.title}*${loc} em ${dest}, vale reservar um tempinho para provar uma especialidade local ou um café típico nos arredores.`;
    case "horarios":
      return `Para aproveitar *${activity.title}*${loc} em ${dest} com mais calma, prefira chegar no primeiro horário ou no fim da tarde, evitando os picos de movimento.`;
    case "logistica":
      return `Para *${activity.title}*${loc} em ${dest}, planeje o trajeto com antecedência e já salve o ponto de parada ou estacionamento no mapa.`;
    case "fotos":
      return `Em *${activity.title}*${loc} (${dest}), aproveite a luz natural da manhã ou do entardecer para registrar fotos especiais em família.`;
    case "familia":
      return `No passeio *${activity.title}*${loc} em ${dest}, vá sem pressa, leve água e um lanchinho na mochila para manter o ritmo confortável para todos.`;
    case "economia":
      return `Antes de ir a *${activity.title}*${loc} em ${dest}, confira se há ingressos antecipados, combos ou descontos para família.`;
    default:
      return `Ao redor de *${activity.title}*${loc} em ${dest}, vale explorar as ruas e atrações vizinhas a pé para descobrir cantinhos fora do óbvio.`;
  }
}

/** Generates a daily destination tip based on the trip itinerary using AI with deterministic fallback. */
export async function generateReminderDestinationTip(params: {
  db: any;
  familyId: string;
  trip: {
    title: string;
    destination?: string | null | undefined;
    start_date: string;
    end_date: string;
  };
  activities?: ReminderActivityInput[] | undefined;
  daysLeft?: number | undefined;
}): Promise<string> {
  const fallback = buildFallbackDestinationTip({
    destination: params.trip.destination,
    title: params.trip.title,
    activities: params.activities,
    daysLeft: params.daysLeft,
  });

  try {
    const { data: fam } = await params.db
      .from("families")
      .select("deepseek_api_key, openai_api_key, ai_provider, notification_settings")
      .eq("id", params.familyId)
      .maybeSingle();

    const cfg = resolveAiConfigFromFamilyRow((fam as FamilyAiRow | null) ?? null);
    if (!cfg.activeKey && (!cfg.gatewayKey || !cfg.connectionKey)) {
      return fallback;
    }

    const { endpoint, model, headers } = buildAiRequestTarget(cfg);
    const acts = (params.activities || []).slice(0, 25);
    const itinerarySummary =
      acts.length > 0
        ? acts
            .map((a) => {
              const when = [a.date, a.time].filter(Boolean).join(" ");
              const where = a.location ? ` @ ${a.location}` : "";
              return `- ${when ? `[${when}] ` : ""}${a.title}${where}`;
            })
            .join("\n")
        : "Nenhuma atividade cadastrada ainda no roteiro.";

    const dest = params.trip.destination?.trim() || params.trip.title;
    const daysInfo =
      params.daysLeft !== undefined ? `Faltam ${params.daysLeft} ${params.daysLeft === 1 ? "dia" : "dias"} para a viagem.` : "";

    const { topic, activity: focusAct } = pickReminderTipFocus({
      activities: acts,
      daysLeft: params.daysLeft,
    });
    const focusHint = focusAct
      ? `Tema obrigatório de hoje: "${topic.label}" — ${topic.instruction}\nPasseio em foco: "${focusAct.title}"${focusAct.location ? ` (${focusAct.location})` : ""}.`
      : `Tema obrigatório de hoje: "${topic.label}" — ${topic.instruction}`;

    const prompt =
      `Viagem: ${params.trip.title}\n` +
      `Destino: ${dest}\n` +
      `Período: ${params.trip.start_date} a ${params.trip.end_date}\n` +
      `${daysInfo}\n` +
      `Roteiro planejado:\n${itinerarySummary}\n\n` +
      `${focusHint}\n` +
      `Escreva UMA dica curta, criativa, prática e específica (2 a 3 frases, no máximo 280 caracteres) sobre ${dest}, seguindo o tema obrigatório de hoje e evitando repetir dicas genéricas de "confirmar horário de funcionamento". Em português do Brasil, pronta para WhatsApp (sem saudações, sem título e sem listas).`;

    if (cfg.activeProvider === "gemini" && cfg.activeKey) {
      const g = await callGeminiGenerateContent({
        apiKey: cfg.activeKey,
        systemInstruction:
          "Você é o assistente de viagens da família Maluki. Gere apenas uma dica objetiva e prática sobre o destino baseada no roteiro.",
        parts: [{ text: prompt }],
        maxOutputTokens: 220,
        timeoutMs: 12000,
      });
      return g.ok && g.text ? g.text : fallback;
    }

    const response = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model,
        messages: [
          {
            role: "system",
            content: "Você é o assistente de viagens da família Maluki. Gere apenas uma dica objetiva e prática sobre o destino baseada no roteiro.",
          },
          { role: "user", content: prompt },
        ],
        stream: false,
        max_tokens: 220,
      }),
      signal: AbortSignal.timeout(12000),
    });

    if (!response.ok) return fallback;
    const res = (await response.json()) as { choices?: { message?: { content?: string } }[] };
    const text = res.choices?.[0]?.message?.content?.trim();
    return text || fallback;
  } catch {
    return fallback;
  }
}
