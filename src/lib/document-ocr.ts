import { inferDocumentMimeType } from "@/lib/documents";

export type DocumentOcrPayload = {
  fileName: string;
  text?: string;
  inlineData?: {
    mimeType: string;
    data: string;
  };
};

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const commaIdx = result.indexOf(",");
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error("Não foi possível ler o arquivo."));
    reader.readAsDataURL(file);
  });
}

async function extractPdfTextFallback(file: File): Promise<string> {
  try {
    const [pdfjsLib, workerModule] = await Promise.all([
      import("pdfjs-dist"),
      import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
    ]);
    pdfjsLib.GlobalWorkerOptions.workerSrc = workerModule.default;

    const buffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buffer) }).promise;
    const maxPages = Math.min(pdf.numPages, 6);
    const pages: string[] = [];

    for (let i = 1; i <= maxPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      const pageText = content.items
        .map((item) => ("str" in item ? item.str : ""))
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      if (pageText) pages.push(pageText);
    }

    return pages.join("\n").trim();
  } catch {
    return "";
  }
}

/**
 * Prepares a PDF or image for cloud AI extraction (no local OCR).
 * Sends raw base64 `inlineData` for Gemini, plus optional PDF text fallback for DeepSeek.
 */
export async function prepareDocumentForOcr(
  file: File,
  onStatus?: (msg: string) => void,
): Promise<DocumentOcrPayload> {
  const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
  const isImage = file.type.startsWith("image/");

  if (!isPdf && !isImage) {
    throw new Error("Formato não suportado. Envie um PDF ou imagem (.png, .jpg).");
  }

  onStatus?.("Preparando arquivo para envio…");
  const mimeType = inferDocumentMimeType(file.name, file.type) || (isPdf ? "application/pdf" : "image/jpeg");
  const base64 = await readFileAsBase64(file);
  const text = isPdf ? await extractPdfTextFallback(file) : undefined;

  return {
    fileName: file.name,
    inlineData: { mimeType, data: base64 },
    ...(text ? { text } : {}),
  };
}
