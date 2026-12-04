import { useEffect, useState } from "react";
import { AlertCircle, Download, ExternalLink, FileText, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  inferDocumentMimeType,
  isImageDocument,
  isPdfDocument,
} from "@/lib/documents";

export type PreviewDocument = {
  title: string;
  fileName: string;
  filePath?: string;
  url: string;
  downloadUrl?: string;
};

type Props = {
  doc: PreviewDocument | null;
  onClose: () => void;
};

/** Modal in-app para visualizar documentos e comprovantes sem usar window.open(). */
export function DocumentPreviewModal({ doc, onClose }: Props) {
  const fileName = doc?.fileName ?? "";
  const filePath = doc?.filePath;
  const isImage = isImageDocument(fileName, filePath);
  const isPdf = isPdfDocument(fileName, filePath);

  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [renderError, setRenderError] = useState(false);

  useEffect(() => {
    setBlobUrl(null);
    setLoadError(null);
    setRenderError(false);

    if (!doc?.url) return;

    const controller = new AbortController();
    let objectUrl: string | null = null;
    setLoading(true);

    fetch(doc.url, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`Falha ao carregar o arquivo (${res.status}).`);
        }
        const rawBlob = await res.blob();
        const mime =
          inferDocumentMimeType(doc.fileName, res.headers.get("content-type")) ??
          (doc.filePath ? inferDocumentMimeType(doc.filePath) : undefined) ??
          rawBlob.type;

        const typedBlob =
          mime && rawBlob.type !== mime
            ? new Blob([rawBlob], { type: mime })
            : rawBlob;

        objectUrl = URL.createObjectURL(typedBlob);
        if (!controller.signal.aborted) {
          setBlobUrl(objectUrl);
        } else {
          URL.revokeObjectURL(objectUrl);
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setLoadError(
          err instanceof Error ? err.message : "Não foi possível carregar o arquivo.",
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [doc]);

  const previewSrc = blobUrl ?? (!loadError ? undefined : isImage ? doc?.url : undefined);
  const downloadHref = blobUrl ?? doc?.downloadUrl ?? doc?.url;

  return (
    <Dialog open={!!doc} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="w-[calc(100vw-1.5rem)] sm:max-w-3xl max-h-[90dvh] flex flex-col p-4 sm:p-6">
        <DialogHeader className="shrink-0">
          <DialogTitle className="flex items-center gap-2 text-lg sm:text-xl font-display pr-6 truncate">
            <FileText className="size-5 shrink-0 text-primary" />
            <span className="truncate">{doc?.title || "Documento"}</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground truncate">
            {fileName}
          </DialogDescription>
        </DialogHeader>

        {doc && (
          <div className="flex-1 min-h-0 overflow-auto rounded-xl border bg-muted/30 flex items-center justify-center p-2">
            {loading ? (
              <div className="py-12 px-4 text-center space-y-2">
                <Loader2 className="size-8 mx-auto animate-spin text-primary" />
                <p className="text-sm text-muted-foreground">Carregando arquivo…</p>
              </div>
            ) : isImage && previewSrc && !renderError ? (
              <img
                src={previewSrc}
                alt={doc.title}
                referrerPolicy="no-referrer"
                onError={() => setRenderError(true)}
                className="max-h-[65dvh] max-w-full rounded-lg object-contain"
              />
            ) : isPdf && blobUrl && !renderError ? (
              <iframe
                src={blobUrl}
                title={doc.title}
                onError={() => setRenderError(true)}
                className="w-full h-[65dvh] rounded-lg border-0 bg-white"
              />
            ) : loadError || renderError ? (
              <div className="py-12 px-4 text-center space-y-2 max-w-md">
                <AlertCircle className="size-10 mx-auto text-destructive" />
                <p className="text-sm font-medium">
                  Não foi possível pré-visualizar este arquivo aqui.
                </p>
                <p className="text-xs text-muted-foreground">
                  {loadError ?? "Use os botões abaixo para baixar ou abrir em outra aba."}
                </p>
              </div>
            ) : (
              <div className="py-12 px-4 text-center space-y-3">
                <FileText className="size-12 mx-auto text-muted-foreground" />
                <p className="text-sm text-muted-foreground">
                  Pré-visualização indisponível para este formato ({fileName}).
                </p>
              </div>
            )}
          </div>
        )}

        <DialogFooter className="shrink-0 flex-row justify-end gap-2 pt-2">
          {doc && (
            <>
              <Button asChild variant="outline" size="sm" className="gap-1.5">
                <a
                  href={downloadHref}
                  download={doc.fileName}
                  {...(blobUrl || doc.downloadUrl
                    ? {}
                    : { target: "_blank", rel: "noreferrer" })}
                >
                  <Download className="size-4" />
                  Baixar
                </a>
              </Button>
              <Button asChild variant="secondary" size="sm" className="gap-1.5">
                <a href={doc.url} target="_blank" rel="noreferrer">
                  <ExternalLink className="size-4" />
                  Abrir em nova aba
                </a>
              </Button>
            </>
          )}
          <Button type="button" size="sm" onClick={onClose}>
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
