export type DocumentOcrPayload = {
  fileName: string;
  text?: string;
  imageDataUrl?: string;
};

async function runTesseractOcr(source: File | HTMLCanvasElement): Promise<string> {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("por+eng");
  try {
    const result = await worker.recognize(source);
    return result.data.text.replace(/\s+/g, " ").trim();
  } finally {
    await worker.terminate();
  }
}

async function pageHasEmbeddedImages(page: any, pdfjsLib: any): Promise<boolean> {
  try {
    const opList = await page.getOperatorList();
    const imgOps = new Set([
      pdfjsLib.OPS.paintImageXObject,
      pdfjsLib.OPS.paintInlineImageXObject,
      pdfjsLib.OPS.paintImageMaskXObject,
    ]);
    return (opList.fnArray as number[]).some((fn) => imgOps.has(fn));
  } catch {
    return false;
  }
}

async function renderPageToCanvas(page: any, scale = 1.8): Promise<HTMLCanvasElement> {
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D indisponível para OCR.");
  await page.render({ canvasContext: ctx, viewport }).promise;
  return canvas;
}

async function extractPdfTextWithImageOcr(
  file: File,
  onStatus?: (msg: string) => void,
): Promise<string> {
  const [pdfjsLib, workerModule] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
  ]);
  pdfjsLib.GlobalWorkerOptions.workerSrc = workerModule.default;

  const buffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buffer) }).promise;
  const maxPages = Math.min(pdf.numPages, 4);
  const textParts: string[] = [];
  const ocrParts: string[] = [];

  for (let i = 1; i <= maxPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const pageText = content.items
      .map((item) => ("str" in item ? item.str : ""))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    if (pageText) textParts.push(pageText);

    // For the first 2 pages, run local OCR when the page has embedded images or very little selectable text
    if (i <= 2) {
      const hasImages = await pageHasEmbeddedImages(page, pdfjsLib);
      if (hasImages || pageText.length < 300) {
        onStatus?.(`Lendo imagens da página ${i} (OCR)...`);
        const canvas = await renderPageToCanvas(page);
        const ocrText = await runTesseractOcr(canvas);
        if (ocrText) ocrParts.push(ocrText);
      }
    }
  }

  return [textParts.join("\n"), ocrParts.join("\n")].filter(Boolean).join("\n\n").trim();
}

/** Extracts text from PDFs (including embedded images via local Tesseract OCR) or images, without needing OpenAI. */
export async function prepareDocumentForOcr(
  file: File,
  onStatus?: (msg: string) => void,
): Promise<DocumentOcrPayload> {
  const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
  if (isPdf) {
    onStatus?.("Extraindo dados do PDF...");
    const text = await extractPdfTextWithImageOcr(file, onStatus);
    return { fileName: file.name, text };
  }

  if (file.type.startsWith("image/")) {
    onStatus?.("Lendo texto da imagem (OCR)...");
    const text = await runTesseractOcr(file);
    return { fileName: file.name, text };
  }

  throw new Error("Formato não suportado. Envie um PDF ou imagem (.png, .jpg).");
}
