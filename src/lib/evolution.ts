import { normalizeWhatsApp } from "@/lib/phone";

export interface EvolutionEndpointParts {
  isEvolution: boolean;
  baseUrl: string;
  instance: string;
  fullUrl: string;
}

export interface WhatsAppRecipient {
  name?: string;
  email?: string;
  phone?: string;
}

export interface WhatsAppDispatchResult {
  ok: boolean;
  status: number;
  sentCount: number;
  failedCount: number;
  provider: "evolution" | "webhook";
  message: string;
}

const EVOLUTION_SEND_TEXT_RE = /^(https?:\/\/.+?)\/message\/sendText\/([^/?#]+)(?:[/?#].*)?$/i;

/**
 * Analisa uma URL salva e identifica se ela aponta para o endpoint
 * `/message/sendText/{instance}` da Evolution API.
 */
export function parseEvolutionEndpoint(rawUrl?: string | null): EvolutionEndpointParts {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed) {
    return { isEvolution: false, baseUrl: "", instance: "", fullUrl: "" };
  }

  const match = trimmed.match(EVOLUTION_SEND_TEXT_RE);
  if (!match) {
    return { isEvolution: false, baseUrl: trimmed.replace(/\/+$/, ""), instance: "", fullUrl: trimmed };
  }

  const baseUrl = match[1].replace(/\/+$/, "");
  const instance = decodeURIComponent(match[2]).trim();
  return {
    isEvolution: true,
    baseUrl,
    instance,
    fullUrl: `${baseUrl}/message/sendText/${encodeURIComponent(instance)}`,
  };
}

/**
 * Monta a URL completa de envio de texto da Evolution API a partir da URL base e instância.
 */
export function buildEvolutionSendTextUrl(baseUrl: string, instance: string): string {
  const parsed = parseEvolutionEndpoint(baseUrl);
  const cleanBase = (parsed.isEvolution ? parsed.baseUrl : baseUrl.trim()).replace(/\/+$/, "");
  const cleanInstance = (instance || parsed.instance).trim();

  if (!cleanBase || !cleanInstance) return "";
  return `${cleanBase}/message/sendText/${encodeURIComponent(cleanInstance)}`;
}

/**
 * Formata o número para o padrão esperado pela Evolution API (somente dígitos, com DDI).
 * Ex.: "(31) 99999-8888" -> "5531999998888"
 */
export function formatEvolutionNumber(raw?: string | null): string {
  const normalized = normalizeWhatsApp(raw);
  return normalized ? normalized.replace(/\D/g, "") : "";
}

/**
 * Personaliza a mensagem de WhatsApp iniciando com o primeiro nome do destinatário,
 * sem duplicar saudação caso o texto já comece com "Olá" ou já mencione o nome na primeira linha.
 */
export function personalizeWhatsAppText(text: string, recipientName?: string | null): string {
  const cleanName = (recipientName || "").trim();
  if (!cleanName || cleanName.toLowerCase() === "membro") {
    return text;
  }
  const firstName = cleanName.split(/\s+/)[0];
  if (!firstName) return text;

  const trimmed = text.trimStart();
  const firstLine = trimmed.split("\n")[0] || "";
  if (/^ol[aá]\b/i.test(trimmed) || firstLine.toLowerCase().includes(firstName.toLowerCase())) {
    return text;
  }

  return `Olá, *${firstName}*! 👋\n\n${text}`;
}

async function extractErrorDetail(res: Response): Promise<string> {
  const rawText = await res.text().catch(() => "");
  if (!rawText) return res.statusText || "";
  try {
    const json = JSON.parse(rawText);
    if (typeof json?.response?.message === "string") return json.response.message;
    if (Array.isArray(json?.response?.message)) return json.response.message.join(", ");
    if (typeof json?.hint === "string") return json.hint;
    if (typeof json?.message === "string") return json.message;
    if (typeof json?.error === "string") return json.error;
  } catch {
    // texto simples
  }
  return rawText.slice(0, 200);
}

/**
 * Envia mensagem de WhatsApp diretamente via Evolution API (quando a URL é `/message/sendText/{instance}`)
 * ou faz fallback para POST JSON em webhook genérico caso uma URL customizada esteja configurada.
 */
export async function dispatchWhatsAppViaConfig({
  url,
  secret,
  recipients,
  text,
  fallbackPayload,
  timeoutMs = 10000,
}: {
  url: string;
  secret?: string | null;
  recipients: WhatsAppRecipient[];
  text: string;
  fallbackPayload?: unknown;
  timeoutMs?: number;
}): Promise<WhatsAppDispatchResult> {
  const parsed = parseEvolutionEndpoint(url);

  if (parsed.isEvolution) {
    const recipientByNumber = new Map<string, { number: string; name?: string }>();
    for (const r of recipients) {
      const num = formatEvolutionNumber(r.phone);
      if (num.length < 10) continue;
      if (!recipientByNumber.has(num)) {
        recipientByNumber.set(num, { number: num, name: r.name });
      }
    }
    const uniqueRecipients = Array.from(recipientByNumber.values());

    if (uniqueRecipients.length === 0) {
      return {
        ok: false,
        status: 400,
        sentCount: 0,
        failedCount: 0,
        provider: "evolution",
        message: "Nenhum destinatário com número de WhatsApp válido cadastrado.",
      };
    }

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "User-Agent": "MalukiViagens-Evolution/1.0",
    };

    if (secret?.trim()) {
      headers["apikey"] = secret.trim();
    }

    const results = await Promise.allSettled(
      uniqueRecipients.map(async ({ number, name }) => {
        const personalizedText = personalizeWhatsAppText(text, name);
        const res = await fetch(parsed.fullUrl, {
          method: "POST",
          headers,
          body: JSON.stringify({ number, text: personalizedText }),
          signal: AbortSignal.timeout(timeoutMs),
        });

        if (!res.ok) {
          const detail = await extractErrorDetail(res);
          return { ok: false as const, status: res.status, number, detail };
        }

        return { ok: true as const, status: res.status, number, detail: "" };
      }),
    );

    let sentCount = 0;
    let failedCount = 0;
    let lastStatus = 200;
    let firstError = "";

    for (const item of results) {
      if (item.status === "fulfilled") {
        lastStatus = item.value.status;
        if (item.value.ok) {
          sentCount++;
        } else {
          failedCount++;
          if (!firstError) {
            firstError = `HTTP ${item.value.status}${item.value.detail ? ` — ${item.value.detail}` : ""}`;
          }
        }
      } else {
        failedCount++;
        lastStatus = 0;
        if (!firstError) {
          firstError = item.reason instanceof Error ? item.reason.message : "Erro de conexão";
        }
      }
    }

    if (sentCount === 0) {
      return {
        ok: false,
        status: lastStatus,
        sentCount: 0,
        failedCount,
        provider: "evolution",
        message: `Falha ao enviar pela Evolution API: ${firstError || "erro desconhecido"}`,
      };
    }

    const msg =
      failedCount > 0
        ? `WhatsApp enviado via Evolution API para ${sentCount} destinatário(s) (${failedCount} falha(s): ${firstError}).`
        : `WhatsApp enviado via Evolution API para ${sentCount} destinatário(s)!`;

    return {
      ok: true,
      status: lastStatus,
      sentCount,
      failedCount,
      provider: "evolution",
      message: msg,
    };
  }

  // Fallback para webhook genérico caso haja uma URL customizada legada
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "User-Agent": "MalukiViagens-Webhook/1.0",
  };
  if (secret?.trim()) {
    headers["X-Webhook-Secret"] = secret.trim();
    headers["Authorization"] = `Bearer ${secret.trim()}`;
  }

  try {
    const res = await fetch(parsed.fullUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(fallbackPayload ?? { formatted_message: text, recipients }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!res.ok) {
      const detail = await extractErrorDetail(res);
      return {
        ok: false,
        status: res.status,
        sentCount: 0,
        failedCount: recipients.length,
        provider: "webhook",
        message: `O endpoint respondeu com erro HTTP ${res.status}${detail ? `: ${detail}` : "."}`,
      };
    }

    return {
      ok: true,
      status: res.status,
      sentCount: recipients.length || 1,
      failedCount: 0,
      provider: "webhook",
      message: `Notificação enviada com sucesso! (HTTP ${res.status})`,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Erro desconhecido";
    return {
      ok: false,
      status: 0,
      sentCount: 0,
      failedCount: recipients.length,
      provider: "webhook",
      message: `Falha ao conectar com a URL configurada: ${msg}`,
    };
  }
}
