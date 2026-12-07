import { z } from "zod";

export const ExtractedReservationSchema = z.object({
  title: z.string().default(""),
  provider: z.string().default(""),
  confirmation_code: z.string().default(""),
  starts_at: z.string().default(""),
  ends_at: z.string().default(""),
  address: z.string().default(""),
  cost: z.union([z.number(), z.string()]).optional(),
});

export type ExtractedReservationData = {
  title: string;
  provider: string;
  confirmation_code: string;
  starts_at: string;
  ends_at: string;
  address: string;
  cost: string;
};

export type ExtractedFlightData = ExtractedReservationData;

const LOCAL_DT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

function normalizeLocalDatetime(value: string | undefined): string {
  if (!value) return "";
  const trimmed = value.trim();
  if (LOCAL_DT_RE.test(trimmed)) return trimmed.slice(0, 16);
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}T${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`;
}

/** Parses and normalizes the JSON returned by AI for a flight or accommodation document. */
export function parseReservationExtractionJson(rawText: string): ExtractedReservationData | null {
  const jsonMatch = rawText.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return null;

  try {
    const raw = JSON.parse(jsonMatch[0]);
    const parsed = ExtractedReservationSchema.safeParse(raw);
    if (!parsed.success) return null;

    const rawCost = parsed.data.cost;
    let numericCost = 0;
    if (typeof rawCost === "number") {
      numericCost = rawCost;
    } else if (typeof rawCost === "string") {
      let cleaned = rawCost.replace(/[^\d.,]/g, "");
      if (cleaned.includes(",")) {
        cleaned = cleaned.replace(/\./g, "").replace(",", ".");
      }
      numericCost = Number(cleaned);
    }

    return {
      title: parsed.data.title.trim(),
      provider: parsed.data.provider.trim(),
      confirmation_code: parsed.data.confirmation_code.trim().toUpperCase(),
      starts_at: normalizeLocalDatetime(parsed.data.starts_at),
      ends_at: normalizeLocalDatetime(parsed.data.ends_at),
      address: parsed.data.address.trim(),
      cost: numericCost > 0 && Number.isFinite(numericCost) ? String(numericCost) : "",
    };
  } catch {
    return null;
  }
}

export const parseFlightExtractionJson = parseReservationExtractionJson;
