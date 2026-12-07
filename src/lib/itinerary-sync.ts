import type { QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { reservationFields } from "@/lib/reservation-fields";

export type LinkedTimelineSource =
  | { type: "reservation"; kind: string; title: string; confirmation_code?: string | null }
  | { type: "expense"; description: string }
  | { type: "checklist"; title: string }
  | { type: "document"; title: string; file_name?: string | null }
  | { type: "emergency"; name: string };

type ActivityCandidate = {
  id: string;
  title: string;
  notes?: string | null;
};

/** Returns IDs of timeline activities linked to a removed organization item. */
export function findLinkedActivityIds(
  activities: ActivityCandidate[],
  source: LinkedTimelineSource,
): string[] {
  if (source.type === "reservation") {
    const cleanTitle = source.title.trim();
    const endLabel = reservationFields(source.kind).end;
    const endTitle = endLabel ? `${cleanTitle} (${endLabel})` : null;
    const code = source.confirmation_code?.trim();

    return activities
      .filter((a) => {
        const t = a.title.trim();
        if (t === cleanTitle || (endTitle && t === endTitle)) return true;
        if (code && a.notes?.includes(`Cód. ${code}`)) return true;
        return false;
      })
      .map((a) => a.id);
  }

  if (source.type === "expense") {
    const desc = source.description.trim();
    return activities
      .filter((a) => a.title.trim() === desc && Boolean(a.notes?.startsWith("Gasto (")))
      .map((a) => a.id);
  }

  if (source.type === "checklist") {
    const target = `Checklist: ${source.title.trim()}`;
    return activities.filter((a) => a.title.trim() === target).map((a) => a.id);
  }

  if (source.type === "document") {
    const byFile = source.file_name ? `Documento: ${source.file_name.trim()}` : null;
    const byTitle = `Documento: ${source.title.trim()}`;
    return activities
      .filter((a) => {
        const t = a.title.trim();
        return t === byTitle || (byFile !== null && t === byFile);
      })
      .map((a) => a.id);
  }

  const target = `Emergência: ${source.name.trim()}`;
  return activities.filter((a) => a.title.trim() === target).map((a) => a.id);
}

/** Deletes linked timeline activities in Supabase and refreshes the activities cache. */
export async function deleteLinkedTimelineActivities(
  tripId: string,
  source: LinkedTimelineSource,
  qc: QueryClient,
) {
  const { data: acts, error } = await supabase
    .from("activities")
    .select("id, title, notes")
    .eq("trip_id", tripId);

  if (error || !acts || acts.length === 0) return;

  const ids = findLinkedActivityIds(acts, source);
  if (ids.length === 0) return;

  const { error: delErr } = await supabase.from("activities").delete().in("id", ids);
  if (!delErr) {
    qc.invalidateQueries({ queryKey: ["activities", tripId] });
  }
}
