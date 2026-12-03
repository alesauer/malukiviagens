import { createServerFn } from "@tanstack/react-start";
import crypto from "node:crypto";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getServiceSupabase } from "@/lib/supabase-service";

export interface CoverSuggestion {
  id: string;
  title: string;
  thumbUrl: string;
  fullUrl: string;
  width: number;
  height: number;
}

interface WikimediaPage {
  pageid?: number;
  title?: string;
  imageinfo?: Array<{
    url?: string;
    thumburl?: string;
    mime?: string;
    width?: number;
    height?: number;
  }>;
}

const EXCLUDED_TITLE_RE = /\b(flag|bandeira|map|mapa|coat|brasao|brasão|logo|icon|emblem|seal|locator|svg)\b/i;

/**
 * Filtra e normaliza candidatos retornados pela API do Wikimedia Commons
 * para manter apenas fotos reais em boa resolução.
 */
export function filterCoverCandidates(pages: WikimediaPage[], limit = 4): CoverSuggestion[] {
  const results: CoverSuggestion[] = [];
  const seen = new Set<string>();

  for (const page of pages) {
    const info = page.imageinfo?.[0];
    if (!info) continue;

    const mime = (info.mime || "").toLowerCase();
    if (!mime.startsWith("image/") || mime.includes("svg") || mime.includes("tiff")) continue;

    const width = info.width || 0;
    const height = info.height || 0;
    if (width < 600 || height < 350) continue;
    // Evita imagens excessivamente verticais para capa horizontal
    if (height > width * 1.15) continue;

    const rawTitle = (page.title || "").replace(/^File:/i, "").replace(/\.[^.]+$/, "").replace(/_/g, " ");
    if (EXCLUDED_TITLE_RE.test(rawTitle)) continue;

    const thumbUrl = info.thumburl || info.url || "";
    const fullUrl = info.url || thumbUrl;
    if (!thumbUrl || seen.has(thumbUrl)) continue;
    seen.add(thumbUrl);

    results.push({
      id: String(page.pageid || results.length + 1),
      title: rawTitle.slice(0, 80),
      thumbUrl,
      fullUrl,
      width,
      height,
    });

    if (results.length >= limit) break;
  }

  return results;
}

async function queryWikimediaPhotos(term: string, limit = 4): Promise<CoverSuggestion[]> {
  const cleanTerm = term.trim();
  if (!cleanTerm) return [];

  const url =
    `https://commons.wikimedia.org/w/api.php?action=query` +
    `&generator=search&gsrnamespace=6` +
    `&gsrsearch=${encodeURIComponent(cleanTerm)}` +
    `&gsrlimit=14&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=960&format=json&origin=*`;

  const res = await fetch(url, {
    headers: { "User-Agent": "MalukiViagens/1.0 (https://viagens.sauer.pro.br)" },
    signal: AbortSignal.timeout(8000),
  });

  if (!res.ok) return [];
  const json = (await res.json()) as { query?: { pages?: Record<string, WikimediaPage> } };
  const pages = Object.values(json?.query?.pages || {});
  return filterCoverCandidates(pages, limit);
}

const SearchCoversSchema = z.object({
  query: z.string().trim().min(2),
});

/**
 * Busca até 4 sugestões automáticas de fotos de capa para os destinos informados.
 */
export const searchTripCoverSuggestions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => SearchCoversSchema.parse(d))
  .handler(async ({ data }) => {
    const terms = data.query
      .split(/[/;—–•|]+/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 2);

    const uniqueTerms = Array.from(new Set(terms.length > 0 ? terms : [data.query])).slice(0, 4);
    const collected: CoverSuggestion[] = [];
    const seenUrls = new Set<string>();

    try {
      if (uniqueTerms.length === 1) {
        const items = await queryWikimediaPhotos(uniqueTerms[0], 4);
        return { ok: true, items };
      }

      // Quando há vários destinos, busca em paralelo e intercala até completar 4 capas
      const batches = await Promise.allSettled(
        uniqueTerms.map((term) => queryWikimediaPhotos(term, 2)),
      );

      for (const batch of batches) {
        if (batch.status !== "fulfilled") continue;
        for (const item of batch.value) {
          if (seenUrls.has(item.thumbUrl)) continue;
          seenUrls.add(item.thumbUrl);
          collected.push(item);
          if (collected.length >= 4) break;
        }
        if (collected.length >= 4) break;
      }

      return { ok: true, items: collected.slice(0, 4) };
    } catch {
      return { ok: false, items: [] as CoverSuggestion[] };
    }
  });

const UploadCoverFromUrlSchema = z.object({
  familyId: z.string().uuid(),
  imageUrl: z.string().url(),
});

/**
 * Faz o download server-side da capa sugerida selecionada e salva no bucket privado
 * `documents` em `<family_id>/covers/` para exibição via `useTripCover`.
 */
export const uploadTripCoverFromUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => UploadCoverFromUrlSchema.parse(d))
  .handler(async ({ data, context }) => {
    const callerId = context.claims?.sub as string | undefined;
    if (!callerId) throw new Error("Usuário não autenticado.");

    const serviceDb = getServiceSupabase();

    const { data: membership } = await serviceDb
      .from("family_members")
      .select("user_id")
      .eq("family_id", data.familyId)
      .eq("user_id", callerId)
      .maybeSingle();

    if (!membership) {
      throw new Error("Sem permissão para enviar capa nesta família.");
    }

    const res = await fetch(data.imageUrl, {
      headers: { "User-Agent": "MalukiViagens/1.0 (https://viagens.sauer.pro.br)" },
      signal: AbortSignal.timeout(12000),
    });

    if (!res.ok) {
      throw new Error(`Não foi possível baixar a imagem selecionada (HTTP ${res.status}).`);
    }

    const contentType = res.headers.get("content-type") || "image/jpeg";
    const ext = contentType.includes("png") ? "png" : contentType.includes("webp") ? "webp" : "jpg";
    const arrayBuf = await res.arrayBuffer();
    const coverPath = `${data.familyId}/covers/${crypto.randomUUID()}-auto.${ext}`;

    const { error: upErr } = await serviceDb.storage
      .from("documents")
      .upload(coverPath, new Uint8Array(arrayBuf), { contentType });

    if (upErr) {
      throw new Error(upErr.message);
    }

    return { ok: true, coverPath };
  });
