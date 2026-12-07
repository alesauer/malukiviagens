import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { ArrowUp, Plane, Sparkles, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useFamily } from "@/lib/family";
import { askAssistant } from "@/lib/ai.functions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { AssistantMessageCard } from "@/components/chat/MarkdownContent";
import { GuidedTripBuilder } from "@/components/chat/GuidedTripBuilder";

export const Route = createFileRoute("/_authenticated/assistente")({
  validateSearch: z.object({ trip: z.string().optional() }),
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Assistente de viagem — Maluki Viagens" },
      { name: "description", content: "Peça roteiros, dicas de passeios e restaurantes para a sua viagem." },
      { property: "og:title", content: "Assistente de viagem — Maluki Viagens" },
      { property: "og:description", content: "Peça roteiros, dicas de passeios e restaurantes para a sua viagem." },
    ],
  }),
  component: Assistant,
});

type Msg = { role: "user" | "assistant"; content: string };
const PROMPTS = ["Monte um roteiro de 3 dias com crianças", "Onde comer bem e barato no destino?", "O que não pode faltar na mala?", "Passeios para dia de chuva"];

function Assistant() {
  const search = Route.useSearch();
  const ask = useServerFn(askAssistant);
  const { data: family } = useFamily();
  const qc = useQueryClient();
  const [tripId, setTripId] = useState<string | undefined>(search.trip);
  const [guidedOpen, setGuidedOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [creatingTrip, setCreatingTrip] = useState(false);
  const [newTripForm, setNewTripForm] = useState({
    destination: "",
    title: "",
    start_date: "",
    end_date: "",
  });
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const { data: trips = [] } = useQuery({
    queryKey: ["trips"],
    queryFn: async () => (await supabase.from("trips").select("*").order("start_date")).data ?? [],
  });

  const selectedTrip = trips.find((t) => t.id === tripId);

  function handleStartGuided() {
    if (selectedTrip) {
      setGuidedOpen(true);
    } else {
      setNewTripForm({ destination: "", title: "", start_date: "", end_date: "" });
      setCreateOpen(true);
    }
  }

  async function handleCreateAndStartGuided(e: React.FormEvent) {
    e.preventDefault();
    if (!family?.id) {
      toast.error("Família não carregada.");
      return;
    }
    const dest = newTripForm.destination.trim();
    const title = newTripForm.title.trim() || (dest ? `Viagem para ${dest}` : "");
    if (!title || !newTripForm.start_date || !newTripForm.end_date) {
      toast.error("Preencha cidade, ida e volta.");
      return;
    }
    if (newTripForm.end_date < newTripForm.start_date) {
      toast.error("A data de volta precisa ser depois da ida.");
      return;
    }
    setCreatingTrip(true);
    try {
      const { data: created, error } = await supabase
        .from("trips")
        .insert({
          family_id: family.id,
          title,
          main_destination: dest || null,
          start_date: newTripForm.start_date,
          end_date: newTripForm.end_date,
          category: "ferias",
          budget: 0,
        })
        .select("*")
        .single();
      if (error) throw error;
      await qc.invalidateQueries({ queryKey: ["trips"] });
      setTripId(created.id);
      setCreateOpen(false);
      setGuidedOpen(true);
      toast.success(`Viagem "${created.title}" criada!`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Não foi possível criar a viagem.");
    } finally {
      setCreatingTrip(false);
    }
  }

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs, busy]);

  async function send(text: string) {
    if (!text.trim() || busy) return;
    const next = [...msgs, { role: "user" as const, content: text.trim() }];
    setMsgs(next);
    setInput("");
    setBusy(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const r = await ask({
        data: { messages: next, tripId },
        headers,
      });
      setMsgs([...next, { role: "assistant", content: r.reply }]);
    } catch (err: unknown) {
      console.error("Erro ao chamar assistente:", err);
      const errMsg = err instanceof Error ? err.message : "";
      setMsgs([
        ...next,
        {
          role: "assistant",
          content: errMsg && !errMsg.includes("HTTPError")
            ? `Não consegui responder: ${errMsg}`
            : "Não consegui responder agora. Tente novamente em instantes.",
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col" style={{ minHeight: "calc(100vh - 12rem)" }}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-2xl sm:text-3xl font-semibold"><Sparkles className="size-6 text-accent" /> Assistente</h1>
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <Select value={tripId ?? "none"} onValueChange={(v) => setTripId(v === "none" ? undefined : v)}>
            <SelectTrigger className="w-full sm:w-56"><SelectValue placeholder="Sobre qual viagem?" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Sem viagem específica</SelectItem>
              {trips.map((t) => <SelectItem key={t.id} value={t.id}>{t.title}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button
            type="button"
            onClick={handleStartGuided}
            className="rounded-full gap-1.5 w-full sm:w-auto shadow-soft"
          >
            <Wand2 className="size-4" />
            {selectedTrip
              ? `Montar viagem · ${selectedTrip.main_destination || selectedTrip.title}`
              : "Criar viagem com IA"}
          </Button>
        </div>
      </div>

      {guidedOpen && selectedTrip && (
        <div className="mt-4">
          <GuidedTripBuilder
            trip={selectedTrip}
            familyId={family?.id}
            onClose={() => setGuidedOpen(false)}
          />
        </div>
      )}

      <div className="mt-6 flex-1 space-y-4">
        {msgs.length === 0 && !guidedOpen && (
          <div className="rounded-3xl border bg-card p-5 sm:p-8 text-center shadow-soft">
            <p className="font-display text-xl sm:text-2xl">Como posso ajudar na viagem?</p>
            <div className="mt-4 sm:mt-6 flex flex-wrap justify-center gap-2">
              {PROMPTS.map((p) => (
                <button key={p} onClick={() => send(p)} className="rounded-full border px-3 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm hover:border-primary hover:text-primary transition-colors">{p}</button>
              ))}
            </div>
          </div>
        )}
        {msgs.map((m, i) =>
          m.role === "user" ? (
            <div
              key={i}
              className="ml-auto max-w-[88%] sm:max-w-[80%] rounded-2xl rounded-br-xs bg-primary px-4 py-2.5 sm:py-3 text-xs sm:text-sm text-primary-foreground leading-relaxed shadow-soft whitespace-pre-wrap break-words"
            >
              {m.content}
            </div>
          ) : (
            <AssistantMessageCard key={i} content={m.content} />
          )
        )}
        {busy && (
          <div className="flex items-center gap-2.5 w-fit rounded-2xl border border-border/70 bg-card px-4 py-3 text-xs sm:text-sm text-muted-foreground shadow-xs animate-pulse">
            <Sparkles className="size-4 text-accent animate-spin" />
            <span>Consultando a inteligência artificial…</span>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <form className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] mt-6 flex items-end gap-2 rounded-3xl border bg-card p-2 shadow-soft md:bottom-4" onSubmit={(e) => { e.preventDefault(); send(input); }}>
        <Textarea
          rows={1}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input); } }}
          placeholder="Pergunte qualquer coisa sobre a viagem…"
          className="min-h-10 resize-none border-0 shadow-none focus-visible:ring-0 text-xs sm:text-sm"
        />
        <Button type="submit" size="icon" className="shrink-0 rounded-full" disabled={busy || !input.trim()} aria-label="Enviar"><ArrowUp /></Button>
      </form>
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="w-[calc(100vw-1.5rem)] sm:max-w-md max-h-[88dvh] overflow-y-auto p-5 sm:p-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-display text-xl">
              <Plane className="size-5 text-primary" />
              Criar viagem guiada
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateAndStartGuided} className="space-y-3 pt-1">
            <div className="space-y-1.5">
              <Label htmlFor="guided-new-dest">Cidade / Destino *</Label>
              <Input
                id="guided-new-dest"
                autoFocus
                required
                placeholder="Ex.: Gramado, RS"
                value={newTripForm.destination}
                onChange={(e) => setNewTripForm((p) => ({ ...p, destination: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="guided-new-title">Nome da viagem (opcional)</Label>
              <Input
                id="guided-new-title"
                placeholder="Ex.: Férias em Gramado"
                value={newTripForm.title}
                onChange={(e) => setNewTripForm((p) => ({ ...p, title: e.target.value }))}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="guided-new-start">Ida *</Label>
                <Input
                  id="guided-new-start"
                  required
                  type="date"
                  value={newTripForm.start_date}
                  onChange={(e) => setNewTripForm((p) => ({ ...p, start_date: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="guided-new-end">Volta *</Label>
                <Input
                  id="guided-new-end"
                  required
                  type="date"
                  value={newTripForm.end_date}
                  onChange={(e) => setNewTripForm((p) => ({ ...p, end_date: e.target.value }))}
                />
              </div>
            </div>
            <DialogFooter className="gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => setCreateOpen(false)} disabled={creatingTrip}>
                Cancelar
              </Button>
              <Button type="submit" className="rounded-full" disabled={creatingTrip}>
                {creatingTrip ? "Criando…" : "Criar e começar"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
