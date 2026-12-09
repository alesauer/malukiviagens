import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServiceSupabase } from "@/lib/supabase-service";
import { verifyShortDocToken } from "@/lib/short-doc-link";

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

const ResolveShortDocSchema = z.object({
  id: z.string().uuid(),
  k: z.string().min(5),
});

/**
 * Valida o link curto assinado e gera uma URL assinada curta do Storage para redirecionamento.
 */
export const resolveShortDocumentUrl = createServerFn({ method: "GET" })
  .validator((d: unknown) => ResolveShortDocSchema.parse(d))
  .handler(async ({ data }) => {
    if (!verifyShortDocToken(data.id, data.k)) {
      throw new Error("Este link de documento expirou ou é inválido.");
    }

    const serviceDb = getServiceSupabase();
    const { data: doc, error } = await serviceDb
      .from("documents")
      .select("title, file_name, file_path")
      .eq("id", data.id)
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
  });
