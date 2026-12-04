import { describe, expect, it } from "vitest";
import {
  getFileExtension,
  inferDocumentMimeType,
  isImageDocument,
  isPdfDocument,
} from "./documents";

describe("documents helpers", () => {
  it("extracts extensions safely even with query strings or missing dots", () => {
    expect(getFileExtension("voucher.PDF")).toBe("pdf");
    expect(getFileExtension("fam/abc-123.jfif?token=1")).toBe("jfif");
    expect(getFileExtension("passaporte")).toBe("");
    expect(getFileExtension(".hidden")).toBe("");
  });

  it("infers mime types when browser omits or sends octet-stream", () => {
    expect(inferDocumentMimeType("ticket.pdf", "")).toBe("application/pdf");
    expect(inferDocumentMimeType("ticket.pdf", "application/octet-stream")).toBe(
      "application/pdf",
    );
    expect(inferDocumentMimeType("foto.jfif", "")).toBe("image/jpeg");
    expect(inferDocumentMimeType("foto.png", "image/png; charset=utf-8")).toBe(
      "image/png",
    );
  });

  it("detects images and PDFs with fallback to filePath", () => {
    expect(isImageDocument("passaporte.jpg")).toBe(true);
    expect(isImageDocument("foto.jfif")).toBe(true);
    expect(isImageDocument("sem-extensao", "fam/123.webp")).toBe(true);
    expect(isPdfDocument("reserva.pdf")).toBe(true);
    expect(isPdfDocument("reserva", "fam/456.pdf")).toBe(true);
    expect(isPdfDocument("planilha.xlsx")).toBe(false);
  });
});
