import type { QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { reservationFields } from "@/lib/reservation-fields";

export type LinkedTimelineSource =
  | { type: "reservation"; id?: string; kind: string; title: string; confirmation_code?: string | null }
  | { type: "expense"; id?: string; description: string }
  | { type: "checklist"; id?: string; title: string }
  | { type: "document"; id?: string; title: string; file_name?: string | null }
  | { type: "emergency"; id?: string; name: string };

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
  const refTag = source.id ? `[ref:${source.id}]` : null;
  const norm = (s: string) => s.trim().toLowerCase();

  if (source.type === "reservation") {
    const cleanTitle = norm(source.title);
    const endLabel = reservationFields(source.kind).end;
    const endTitle = endLabel ? norm(`${source.title.trim()} (${endLabel})`) : null;
    const code = source.confirmation_code?.trim().toLowerCase();

    return activities
      .filter((a) => {
        if (refTag && a.notes?.includes(refTag)) return true;
        const t = norm(a.title);
        if (t === cleanTitle || (endTitle && t === endTitle) || t.startsWith(`${cleanTitle} (`)) return true;
        if (code && a.notes?.toLowerCase().includes(`cód. ${code}`)) return true;
        return false;
      })
      .map((a) => a.id);
  }

  if (source.type === "expense") {
    const desc = norm(source.description);
    return activities
      .filter((a) => (refTag && a.notes?.includes(refTag)) || (norm(a.title) === desc && Boolean(a.notes?.startsWith("Gasto ("))))
      .map((a) => a.id);
  }

  if (source.type === "checklist") {
    const target = norm(`Checklist: ${source.title}`);
    return activities
      .filter((a) => (refTag && a.notes?.includes(refTag)) || norm(a.title) === target)
      .map((a) => a.id);
  }

  if (source.type === "document") {
    const byFile = source.file_name ? norm(`Documento: ${source.file_name}`) : null;
    const byTitle = norm(`Documento: ${source.title}`);
    return activities
      .filter((a) => {
        if (refTag && a.notes?.includes(refTag)) return true;
        const t = norm(a.title);
        return t === byTitle || (byFile !== null && t === byFile);
      })
      .map((a) => a.id);
  }

  const target = norm(`Emergência: ${source.name}`);
  return activities
    .filter((a) => (refTag && a.notes?.includes(refTag)) || norm(a.title) === target)
    .map((a) => a.id);
}

/** Deletes linked timeline activities in Supabase and updates the activities cache immediately. */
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

  const idSet = new Set(ids);
  qc.setQueryData(["activities", tripId], (old: Array<{ id: string }> | undefined) =>
    (old ?? []).filter((row) => !idSet.has(row.id)),
  );

  const { error: delErr } = await supabase.from("activities").delete().in("id", ids);
  if (delErr) {
    console.error("[itinerary-sync] Erro ao remover atividades vinculadas:", delErr);
  }
  await qc.invalidateQueries({ queryKey: ["activities", tripId] });
}
