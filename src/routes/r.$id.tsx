import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Download, FileText, Loader2 } from "lucide-react";
import { z } from "zod";
import { resolveShortTripPdfData } from "@/lib/short-doc-link.functions";
import { generateTripItineraryPdf, type TripPdfData } from "@/lib/trip-pdf";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/r/$id")({
  validateSearch: z.object({
    k: z.string().optional(),
  }),
  component: ShortTripPdfDownloadPage,
});

function ShortTripPdfDownloadPage() {
  const { id } = Route.useParams();
  const { k } = Route.useSearch();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [downloadedFile, setDownloadedFile] = useState<string | null>(null);
  const [pdfData, setPdfData] = useState<TripPdfData | null>(null);

  useEffect(() => {
    if (!k) {
      setError("Link incompleto ou inválido.");
      setLoading(false);
      return;
    }

    let active = true;
    void resolveShortTripPdfData({ data: { id, k } })
      .then(async (data) => {
        if (!active) return;
        setPdfData(data);
        setLoading(false);
        setDownloading(true);
        try {
          const fileName = await generateTripItineraryPdf(data);
          if (active) setDownloadedFile(fileName);
        } finally {
          if (active) setDownloading(false);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Não foi possível gerar o roteiro em PDF.");
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [id, k]);

  const handleDownloadAgain = async () => {
    if (!pdfData) return;
    setDownloading(true);
    try {
      const fileName = await generateTripItineraryPdf(pdfData);
      setDownloadedFile(fileName);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-md rounded-3xl border bg-card p-8 text-center shadow-soft">
        <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          {loading || downloading ? (
            <Loader2 className="size-6 animate-spin" />
          ) : (
            <FileText className="size-6" />
          )}
        </div>

        <h1 className="mt-4 font-display text-xl font-semibold text-foreground">
          {error
            ? "Link indisponível"
            : loading || downloading
              ? `Gerando PDF de ${pdfData?.trip.title || "sua viagem"}…`
              : `Roteiro de ${pdfData?.trip.title || "viagem"} pronto!`}
        </h1>

        <p className="mt-2 text-sm text-muted-foreground">
          {error
            ? error
            : downloadedFile
              ? `O download do arquivo "${downloadedFile}" foi iniciado.`
              : "Preparando o arquivo PDF completo com seu roteiro, reservas e contatos."}
        </p>

        <div className="mt-6 flex flex-wrap justify-center gap-3">
          {pdfData && !error && (
            <Button onClick={handleDownloadAgain} disabled={downloading}>
              <Download className="mr-2 size-4" />
              {downloading ? "Gerando..." : "Baixar PDF novamente"}
            </Button>
          )}
          <Button asChild variant="outline">
            <Link to="/auth">Ir para o Maluki</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
