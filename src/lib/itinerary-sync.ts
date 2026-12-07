import type { QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { getActivityOrder, withActivityOrder } from "@/lib/itinerary-order";
import { buildTimelineActivitiesForReservation, reservationFields } from "@/lib/reservation-fields";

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

/** Syncs linked timeline activities when a reservation is edited (from timeline or organization). */
export async function syncLinkedTimelineActivitiesOnReservationUpdate(params: {
  tripId: string;
  previous: { id: string; kind: string; title: string; confirmation_code?: string | null };
  next: {
    kind: string;
    title: string;
    starts_at: string;
    ends_at: string;
    provider?: string;
    confirmation_code?: string;
    address?: string;
    cost?: number;
  };
  qc: QueryClient;
}) {
  const { data: acts, error } = await supabase
    .from("activities")
    .select("id, title, notes")
    .eq("trip_id", params.tripId);

  if (error || !acts || acts.length === 0) return;

  const ids = findLinkedActivityIds(acts, {
    type: "reservation",
    id: params.previous.id,
    kind: params.previous.kind,
    title: params.previous.title,
    confirmation_code: params.previous.confirmation_code,
  });

  if (ids.length === 0) return;

  const entries = buildTimelineActivitiesForReservation({
    kind: params.next.kind,
    title: params.next.title,
    starts_at: params.next.starts_at,
    ends_at: params.next.ends_at,
    provider: params.next.provider,
    confirmation_code: params.next.confirmation_code,
    address: params.next.address,
    cost: params.next.cost,
  });

  const endLabel = reservationFields(params.next.kind).end;
  const endSuffix = endLabel ? ` (${endLabel})` : null;

  await Promise.all(
    ids.map(async (actId) => {
      const existing = acts.find((a) => a.id === actId);
      const isEndEntry = endSuffix && existing?.title.trim().endsWith(endSuffix) && entries.length > 1;
      const target = isEndEntry ? entries[1]! : entries[0]!;
      const ord = getActivityOrder(existing?.notes);
      const baseNotes = [target.notes, `[ref:${params.previous.id}]`].filter(Boolean).join(" ");
      const finalNotes = ord !== null ? withActivityOrder(baseNotes, ord) : baseNotes;

      await supabase
        .from("activities")
        .update({
          title: target.title,
          date: target.date,
          time: target.time,
          location: target.location,
          estimated_cost: target.estimated_cost,
          notes: finalNotes,
        })
        .eq("id", actId);
    }),
  );

  await params.qc.invalidateQueries({ queryKey: ["activities", params.tripId] });
}
