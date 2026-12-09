import { z } from "zod";
import { normalizeChecklistKind, type ChecklistCategoryId } from "@/lib/checklist-template";
import { addDaysToIso } from "@/lib/trip-destinations";

export const PlannedActivitySchema = z.object({
  title: z.string().trim().min(1).max(160),
  dayOffset: z.number().int().min(0).max(60).nullable().optional(),
  time: z
    .string()
    .trim()
    .regex(/^\d{2}:\d{2}$/)
    .nullable()
    .optional(),
  location: z.string().trim().max(200).nullable().optional(),
  estimated_cost: z.number().min(0).max(1_000_000).optional().default(0),
  notes: z.string().trim().max(500).nullable().optional(),
});

export const PlannedChecklistSchema = z.object({
  title: z.string().trim().min(1).max(160),
  kind: z.string().trim().optional().default("antes_viagem"),
});

export const ConversationTripPlanSchema = z.object({
  summary: z.string().trim().max(1200).optional().default(""),
  suggestedTrip: z
    .object({
      title: z.string().trim().max(120).optional().default(""),
      destination: z.string().trim().max(120).optional().default(""),
      suggestedDays: z.number().int().min(1).max(60).optional().default(4),
    })
    .optional()
    .default({ title: "", destination: "", suggestedDays: 4 }),
  activities: z.array(PlannedActivitySchema).max(30).optional().default([]),
  checklistItems: z.array(PlannedChecklistSchema).max(30).optional().default([]),
  generalNotes: z.string().trim().max(1500).optional().default(""),
});

export type PlannedActivityDraft = z.infer<typeof PlannedActivitySchema>;
export type PlannedChecklistDraft = {
  title: string;
  kind: ChecklistCategoryId;
};

export interface ConversationTripPlan {
  summary: string;
  suggestedTrip: {
    title: string;
    destination: string;
    suggestedDays: number;
  };
  activities: PlannedActivityDraft[];
  checklistItems: PlannedChecklistDraft[];
  generalNotes: string;
}

/**
 * Extrai e valida o JSON do plano estruturado retornado pela IA.
 */
export function parseConversationTripPlan(rawText: string): ConversationTripPlan {
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
  const candidate = jsonMatch ? jsonMatch[0] : cleaned;

  const parsedJson = JSON.parse(candidate) as unknown;
  const validated = ConversationTripPlanSchema.parse(parsedJson);

  return {
    summary: validated.summary,
    suggestedTrip: {
      title: validated.suggestedTrip.title,
      destination: validated.suggestedTrip.destination,
      suggestedDays: validated.suggestedTrip.suggestedDays,
    },
    activities: validated.activities.map((a) => ({
      title: a.title,
      dayOffset: a.dayOffset ?? null,
      time: a.time ?? null,
      location: a.location ?? null,
      estimated_cost: Number.isFinite(a.estimated_cost) ? a.estimated_cost : 0,
      notes: a.notes ?? null,
    })),
    checklistItems: validated.checklistItems.map((c) => ({
      title: c.title,
      kind: normalizeChecklistKind(c.kind),
    })),
    generalNotes: validated.generalNotes,
  };
}

/**
 * Converte um dayOffset (0 = primeiro dia) em data ISO dentro do período da viagem.
 * Retorna null se dayOffset for nulo ou se ultrapassar endDate.
 */
export function resolvePlanActivityDate(
  startDate: string | null | undefined,
  endDate: string | null | undefined,
  dayOffset: number | null | undefined,
): string | null {
  if (dayOffset === null || dayOffset === undefined || !startDate) return null;
  if (dayOffset < 0) return null;
  const candidate = dayOffset === 0 ? startDate : addDaysToIso(startDate, dayOffset);
  if (!candidate) return null;
  if (endDate && candidate > endDate) {
    return null;
  }
  return candidate;
}
