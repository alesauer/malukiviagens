import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServiceSupabase } from "@/lib/supabase-service";
import { pruneShortDocLinks, verifyShortDocToken, verifyShortTripPdfToken } from "@/lib/short-doc-link";
import type { TripPdfData } from "@/lib/trip-pdf";

function toPublicDocUrl(signedUrl: string): string {
  const internalBase = (process.env["SUPABASE_URL"] || "").replace(/\/+$/, "");
  const publicBase = (
    process.env["PUBLIC_SUPABASE_URL"] ||
    process.env["SITE_URL"] ||
    ""
  ).replace(/\/+$/, "");
  if (internalBase && publicBase && internalBase !== publicBase && signedUrl.startsWith(internalBase)) {
    return `${publicBase}${signedUrl.slice(internalBase.length)}`;
  }
  return signedUrl;
}

async function signDocumentById(docId: string): Promise<{ title: string; signedUrl: string }> {
  const serviceDb = getServiceSupabase();
  const { data: doc, error } = await serviceDb
    .from("documents")
    .select("title, file_name, file_path")
    .eq("id", docId)
    .maybeSingle();

  if (error || !doc?.file_path) {
    throw new Error("Documento não encontrado.");
  }

  const { data: signed, error: signErr } = await serviceDb.storage
    .from("documents")
    .createSignedUrl(doc.file_path, 60 * 10);

  if (signErr || !signed?.signedUrl) {
    throw new Error("Não foi possível gerar acesso ao documento.");
  }

  return {
    title: doc.title || doc.file_name || "Documento",
    signedUrl: toPublicDocUrl(signed.signedUrl),
  };
}

const ResolveShortDocSchema = z.object({
  id: z.string().uuid(),
  k: z.string().min(5),
});

/**
 * Valida o link curto assinado (`/d/<id>?k=...`) e gera URL assinada do Storage.
 */
export const resolveShortDocumentUrl = createServerFn({ method: "GET" })
  .validator((d: unknown) => ResolveShortDocSchema.parse(d))
  .handler(async ({ data }) => {
    if (!verifyShortDocToken(data.id, data.k)) {
      throw new Error("Este link de documento expirou ou é inválido.");
    }
    return signDocumentById(data.id);
  });

const ResolveShortCodeSchema = z.object({
  code: z.string().trim().min(4).max(16),
});

/**
 * Resolve um código curto (`/s/<codigo>`) armazenado na família e gera URL assinada do Storage.
 */
export const resolveShortCodeDocumentUrl = createServerFn({ method: "GET" })
  .validator((d: unknown) => ResolveShortCodeSchema.parse(d))
  .handler(async ({ data }) => {
    const serviceDb = getServiceSupabase();
    const { data: families, error } = await serviceDb
      .from("families")
      .select("notification_settings")
      .limit(100);

    if (error || !families) {
      throw new Error("Link inválido ou indisponível.");
    }

    let matchedDocId: string | null = null;
    for (const fam of families) {
      const ns = fam.notification_settings as Record<string, unknown> | null;
      if (!ns || typeof ns !== "object") continue;
      const links = pruneShortDocLinks(ns["shortLinks"]);
      const found = links.find((l) => l.code === data.code);
      if (found) {
        matchedDocId = found.docId;
        break;
      }
    }

    if (!matchedDocId) {
      throw new Error("Este link curto expirou ou não foi encontrado.");
    }

    return signDocumentById(matchedDocId);
  });

const ResolveTripPdfSchema = z.object({
  id: z.string().uuid(),
  k: z.string().min(5),
});

/**
 * Valida o token assinado (`/r/<tripId>?k=...`) e retorna os dados completos da viagem
 * para geração e download direto do PDF do roteiro.
 */
export const resolveShortTripPdfData = createServerFn({ method: "GET" })
  .validator((d: unknown) => ResolveTripPdfSchema.parse(d))
  .handler(async ({ data }): Promise<TripPdfData> => {
    if (!verifyShortTripPdfToken(data.id, data.k)) {
      throw new Error("Este link do roteiro em PDF expirou ou é inválido.");
    }

    const serviceDb = getServiceSupabase();
    const { data: trip, error: tripErr } = await serviceDb
      .from("trips")
      .select("id, family_id, title, main_destination, start_date, end_date, category, status, budget, description, photos_url")
      .eq("id", data.id)
      .maybeSingle();

    if (tripErr || !trip) {
      throw new Error("Viagem não encontrada.");
    }

    const [
      { data: family },
      { data: members },
      { data: activities },
      { data: reservations },
      { data: documents },
      { data: emergencyContacts },
    ] = await Promise.all([
      serviceDb.from("families").select("name").eq("id", trip.family_id).maybeSingle(),
      serviceDb
        .from("family_members")
        .select("user_id, role, all_trips_access, allowed_trip_ids")
        .eq("family_id", trip.family_id),
      serviceDb.from("activities").select("*").eq("trip_id", trip.id),
      serviceDb.from("reservations").select("*").eq("trip_id", trip.id),
      serviceDb.from("documents").select("*").eq("trip_id", trip.id),
      serviceDb.from("emergency_contacts").select("*").eq("trip_id", trip.id),
    ]);

    const allowedUserIds = (members || [])
      .filter((m) => {
        if (m.role === "admin" || m.all_trips_access !== false) return true;
        const allowed = Array.isArray(m.allowed_trip_ids) ? m.allowed_trip_ids : [];
        return allowed.includes(trip.id);
      })
      .map((m) => m.user_id);

    const { data: profiles } =
      allowedUserIds.length > 0
        ? await serviceDb.from("profiles").select("id, full_name, phone, email").in("id", allowedUserIds)
        : { data: [] };

    const recipients = (profiles || []).map((p) => ({
      name: p.full_name || "Viajante",
      phone: p.phone,
      email: p.email,
    }));

    return {
      trip: {
        id: trip.id,
        title: trip.title,
        main_destination: trip.main_destination,
        start_date: trip.start_date,
        end_date: trip.end_date,
        category: trip.category,
        status: trip.status,
        budget: trip.budget,
        description: trip.description,
        photos_url: trip.photos_url,
      },
      familyName: family?.name ?? undefined,
      recipients,
      activities: activities || [],
      reservations: reservations || [],
      documents: documents || [],
      emergencyContacts: emergencyContacts || [],
    };
  });
