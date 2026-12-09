import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServiceSupabase } from "@/lib/supabase-service";
import { pruneShortDocLinks, verifyShortDocToken } from "@/lib/short-doc-link";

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
