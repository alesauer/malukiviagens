import { supabase } from "@/integrations/supabase/client";
import type { PreviewDocument } from "@/components/trip/DocumentPreviewModal";

const MIME_BY_EXT: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  jfif: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  svg: "image/svg+xml",
  bmp: "image/bmp",
  avif: "image/avif",
  heic: "image/heic",
  heif: "image/heif",
  ico: "image/x-icon",
  tif: "image/tiff",
  tiff: "image/tiff",
};

const IMAGE_EXTS = new Set([
  "png",
  "jpg",
  "jpeg",
  "jfif",
  "webp",
  "gif",
  "svg",
  "bmp",
  "avif",
  "ico",
  "tif",
  "tiff",
]);

/** Extrai a extensão em minúsculas de um nome ou caminho de arquivo. */
export function getFileExtension(nameOrPath: string): string {
  const clean = nameOrPath.split("?")[0]?.split("#")[0] ?? "";
  const base = clean.split("/").pop() ?? clean;
  const idx = base.lastIndexOf(".");
  if (idx <= 0 || idx === base.length - 1) return "";
  return base.slice(idx + 1).toLowerCase();
}

/** Infere o MIME type correto quando o navegador não fornece ou envia application/octet-stream. */
export function inferDocumentMimeType(fileName: string, providedType?: string | null): string | undefined {
  const normalized = providedType?.split(";")[0]?.trim().toLowerCase();
  if (normalized && normalized !== "application/octet-stream") {
    return normalized;
  }
  const ext = getFileExtension(fileName);
  return ext ? MIME_BY_EXT[ext] : undefined;
}

export function isImageDocument(fileName: string, filePath?: string): boolean {
  const ext = getFileExtension(fileName) || (filePath ? getFileExtension(filePath) : "");
  return IMAGE_EXTS.has(ext);
}

export function isPdfDocument(fileName: string, filePath?: string): boolean {
  const ext = getFileExtension(fileName) || (filePath ? getFileExtension(filePath) : "");
  return ext === "pdf";
}

export type UploadTripDocumentParams = {
  familyId: string;
  tripId: string;
  file: File;
  kind: string;
  reservationId?: string | null;
};

/** Faz upload do arquivo para o bucket privado `documents` com contentType explícito e registra no banco. */
export async function uploadTripDocument({
  familyId,
  tripId,
  file,
  kind,
  reservationId = null,
}: UploadTripDocumentParams): Promise<string> {
  const ext = getFileExtension(file.name) || "bin";
  const path = `${familyId}/${crypto.randomUUID()}.${ext}`;
  const contentType = inferDocumentMimeType(file.name, file.type);

  const up = await supabase.storage.from("documents").upload(
    path,
    file,
    contentType ? { contentType } : undefined,
  );
  if (up.error) throw up.error;

  const { data: u } = await supabase.auth.getUser();
  const title = file.name.replace(/\.[^.]+$/, "") || file.name;

  const { data: row, error } = await supabase
    .from("documents")
    .insert({
      family_id: familyId,
      trip_id: tripId,
      reservation_id: reservationId,
      title,
      kind,
      file_path: path,
      file_name: file.name,
      uploaded_by: u.user?.id ?? null,
    })
    .select("id")
    .single();
  if (error) throw error;
  return row.id;
}

/** Gera URLs assinadas para visualização e download forçado de um documento privado. */
export async function createDocumentPreviewUrls(doc: {
  file_path: string;
  title: string;
  file_name: string;
}): Promise<PreviewDocument> {
  if (!doc.file_path) {
    throw new Error("Caminho do arquivo não encontrado.");
  }

  const [viewRes, downloadRes] = await Promise.all([
    supabase.storage.from("documents").createSignedUrl(doc.file_path, 300),
    supabase.storage.from("documents").createSignedUrl(doc.file_path, 300, {
      download: doc.file_name || true,
    }),
  ]);

  if (viewRes.error) throw viewRes.error;
  if (!viewRes.data?.signedUrl) {
    throw new Error("Não foi possível gerar o link do arquivo.");
  }

  return {
    title: doc.title,
    fileName: doc.file_name,
    filePath: doc.file_path,
    url: viewRes.data.signedUrl,
    downloadUrl: downloadRes.data?.signedUrl ?? viewRes.data.signedUrl,
  };
}
