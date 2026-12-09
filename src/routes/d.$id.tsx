import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { FileText, Loader2 } from "lucide-react";
import { z } from "zod";
import { resolveShortDocumentUrl } from "@/lib/short-doc-link.functions";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/d/$id")({
  validateSearch: z.object({
    k: z.string().optional(),
  }),
  component: ShortDocumentRedirectPage,
});

function ShortDocumentRedirectPage() {
  const { id } = Route.useParams();
  const { k } = Route.useSearch();
  const [error, setError] = useState<string | null>(null);
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(null);
  const [title, setTitle] = useState("Documento");

  useEffect(() => {
    if (!k) {
      setError("Link incompleto ou inválido.");
      return;
    }

    let active = true;
    void resolveShortDocumentUrl({ data: { id, k } })
      .then((res) => {
        if (!active) return;
        setTitle(res.title);
        setResolvedUrl(res.signedUrl);
        window.location.replace(res.signedUrl);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Não foi possível abrir o documento.");
      });

    return () => {
      active = false;
    };
  }, [id, k]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-md rounded-3xl border bg-card p-8 text-center shadow-soft">
        <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          {error ? <FileText className="size-6" /> : <Loader2 className="size-6 animate-spin" />}
        </div>

        <h1 className="mt-4 font-display text-xl font-semibold text-foreground">
          {error ? "Link indisponível" : `Abrindo ${title}…`}
        </h1>

        <p className="mt-2 text-sm text-muted-foreground">
          {error || "Você será redirecionado para o arquivo automaticamente."}
        </p>

        <div className="mt-6 flex justify-center gap-3">
          {resolvedUrl && (
            <Button asChild>
              <a href={resolvedUrl}>Abrir documento</a>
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
