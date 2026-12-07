import { z } from "zod";

export const AI_IMPORT_KINDS = [
  "atividade",
  "hospedagem",
  "voo",
  "onibus",
  "carro",
  "restaurante",
  "ingresso",
  "seguro",
  "gasto",
  "checklist",
  "documento",
  "emergencia",
] as const;

export type AiImportKind = (typeof AI_IMPORT_KINDS)[number];

export const ExtractedItemSchema = z.object({
  title: z.string().default(""),
  provider: z.string().default(""),
  confirmation_code: z.string().default(""),
  starts_at: z.string().default(""),
  ends_at: z.string().default(""),
  address: z.string().default(""),
  cost: z.union([z.number(), z.string()]).optional(),
  date: z.string().default(""),
  time: z.string().default(""),
  location: z.string().default(""),
  notes: z.string().default(""),
  origin: z.string().default(""),
  destination: z.string().default(""),
  description: z.string().default(""),
  category: z.string().default(""),
  amount: z.union([z.number(), z.string()]).optional(),
  paid_by: z.string().default(""),
  owner_name: z.string().default(""),
  name: z.string().default(""),
  phone: z.string().default(""),
  doc_kind: z.string().default(""),
});

export type ExtractedItemData = {
  title: string;
  provider: string;
  confirmation_code: string;
  starts_at: string;
  ends_at: string;
  address: string;
  cost: string;
  date: string;
  time: string;
  location: string;
  notes: string;
  origin: string;
  destination: string;
  description: string;
  category: string;
  amount: string;
  paid_by: string;
  owner_name: string;
  name: string;
  phone: string;
  doc_kind: string;
};

export type ExtractedReservationData = ExtractedItemData;
export type ExtractedFlightData = ExtractedItemData;

const LOCAL_DT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}/;
const TIME_RE = /^\d{2}:\d{2}/;

function normalizeLocalDatetime(value: string | undefined): string {
  if (!value) return "";
  const trimmed = value.trim();
  if (LOCAL_DT_RE.test(trimmed)) return trimmed.slice(0, 16);
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}T${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`;
}

function normalizeMoney(raw: number | string | undefined): string {
  if (raw === undefined) return "";
  let numeric = 0;
  if (typeof raw === "number") {
    numeric = raw;
  } else if (typeof raw === "string") {
    let cleaned = raw.replace(/[^\d.,]/g, "");
    if (cleaned.includes(",")) {
      cleaned = cleaned.replace(/\./g, "").replace(",", ".");
    }
    numeric = Number(cleaned);
  }
  return numeric > 0 && Number.isFinite(numeric) ? String(numeric) : "";
}

/** Parses and normalizes the JSON returned by AI for any trip item document. */
export function parseReservationExtractionJson(rawText: string): ExtractedItemData | null {
  const jsonMatch = rawText.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return null;

  try {
    const raw = JSON.parse(jsonMatch[0]);
    const parsed = ExtractedItemSchema.safeParse(raw);
    if (!parsed.success) return null;
    const d = parsed.data;

    return {
      title: d.title.trim(),
      provider: d.provider.trim(),
      confirmation_code: d.confirmation_code.trim().toUpperCase(),
      starts_at: normalizeLocalDatetime(d.starts_at),
      ends_at: normalizeLocalDatetime(d.ends_at),
      address: d.address.trim(),
      cost: normalizeMoney(d.cost),
      date: ISO_DATE_RE.test(d.date.trim()) ? d.date.trim().slice(0, 10) : "",
      time: TIME_RE.test(d.time.trim()) ? d.time.trim().slice(0, 5) : "",
      location: d.location.trim(),
      notes: d.notes.trim(),
      origin: d.origin.trim(),
      destination: d.destination.trim(),
      description: d.description.trim(),
      category: d.category.trim().toLowerCase(),
      amount: normalizeMoney(d.amount),
      paid_by: d.paid_by.trim(),
      owner_name: d.owner_name.trim(),
      name: d.name.trim(),
      phone: d.phone.trim(),
      doc_kind: d.doc_kind.trim().toLowerCase(),
    };
  } catch {
    return null;
  }
}

export const parseFlightExtractionJson = parseReservationExtractionJson;
