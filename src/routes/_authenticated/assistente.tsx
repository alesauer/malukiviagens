import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Compass,
  Globe2,
  ListChecks,
  MapPin,
  Plane,
  Sparkles,
  Wand2,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useFamily } from "@/lib/family";
import { askAssistant, structureConversationIntoTripPlan } from "@/lib/ai.functions";
import { type ConversationTripPlan } from "@/lib/conversation-plan";
import { fmtDate, tripPhase } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AssistantMessageCard } from "@/components/chat/MarkdownContent";
import { GuidedTripBuilder } from "@/components/chat/GuidedTripBuilder";
import { ConversationPlanDialog } from "@/components/chat/ConversationPlanDialog";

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
type AssistantMode = "hub" | "trip" | "general";

const TRIP_PROMPTS = [
  "Monte um roteiro dia a dia para essa viagem",
  "Onde comer bem com a família no destino?",
  "O que não pode faltar na mala para essa viagem?",
  "Passeios para dia de chuva",
];

const GENERAL_PROMPTS = [
  "Sugira 3 destinos para viajar em julho com crianças",
  "Quais documentos preciso para viajar ao exterior?",
  "Como montar um roteiro de 5 dias sem correria?",
  "Dicas para economizar em passagens e hospedagem",
];

function Assistant() {
  const search = Route.useSearch();
  const ask = useServerFn(askAssistant);
  const structurePlanFn = useServerFn(structureConversationIntoTripPlan);
  const { data: family } = useFamily();
  const qc = useQueryClient();

  const [mode, setMode] = useState<AssistantMode>(search.trip ? "trip" : "hub");
  const [tripId, setTripId] = useState<string | undefined>(search.trip);
  const [hubTripId, setHubTripId] = useState<string>(search.trip || "");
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

  const [planOpen, setPlanOpen] = useState(false);
  const [planLoading, setPlanLoading] = useState(false);
  const [planData, setPlanData] = useState<ConversationTripPlan | null>(null);
  const [planError, setPlanError] = useState<string | null>(null);

  const endRef = useRef<HTMLDivElement>(null);
  const { data: trips = [] } = useQuery({
    queryKey: ["trips"],
    queryFn: async () => (await supabase.from("trips").select("*").order("start_date")).data ?? [],
  });

  const isAdmin = family?.role === "admin";
  const selectedTrip = trips.find((t) => t.id === tripId);
  const upcomingTrip = useMemo(
    () => trips.find((t) => tripPhase(t.start_date, t.end_date) !== "realizada") ?? trips[0],
    [trips],
  );

  useEffect(() => {
    if (!hubTripId && upcomingTrip) {
      setHubTripId(upcomingTrip.id);
    }
  }, [hubTripId, upcomingTrip]);

  function openTripChat(targetTripId: string) {
    if (!targetTripId) return;
    setTripId(targetTripId);
    setMsgs([]);
    setGuidedOpen(false);
    setMode("trip");
  }

  function openGeneralChat() {
    setTripId(undefined);
    setMsgs([]);
    setGuidedOpen(false);
    setMode("general");
  }

  function handleStartGuided() {
    if (!isAdmin) {
      toast.info("Apenas administradores da família podem criar novas viagens.");
      return;
    }
    if (selectedTrip && mode === "trip") {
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
      setMode("trip");
      setCreateOpen(false);
      setGuidedOpen(true);
      toast.success(`Viagem "${created.title}" criada!`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Não foi possível criar a viagem.");
    } finally {
      setCreatingTrip(false);
    }
  }

  async function handleStructurePlan() {
    if (msgs.length === 0) return;
    setPlanOpen(true);
    setPlanLoading(true);
    setPlanError(null);
    setPlanData(null);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await structurePlanFn({
        data: { messages: msgs, tripId },
        headers,
      });
      if (!res.ok) {
        setPlanError(res.message);
      } else {
        setPlanData(res.plan);
      }
    } catch (err: unknown) {
      setPlanError(err instanceof Error ? err.message : "Não foi possível estruturar o plano.");
    } finally {
      setPlanLoading(false);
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
          content:
            errMsg && !errMsg.includes("HTTPError")
              ? `Não consegui responder: ${errMsg}`
              : "Não consegui responder agora. Tente novamente em instantes.",
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  const hasAssistantReply = msgs.some((m) => m.role === "assistant");
  const starterPrompts = mode === "trip" ? TRIP_PROMPTS : GENERAL_PROMPTS;

  return (
    <div className="mx-auto flex max-w-4xl flex-col" style={{ minHeight: "calc(100vh - 12rem)" }}>
      {mode === "hub" ? (
        <div className="space-y-8 py-2">
          <div className="space-y-2 text-center sm:text-left">
            <div className="inline-flex items-center gap-2 rounded-full border border-accent/30 bg-accent/10 px-3 py-1 text-xs font-medium text-accent-foreground">
              <Sparkles className="size-3.5 text-accent" />
              Planejamento inteligente com IA
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight">
              Como você quer usar o Assistente hoje?
            </h1>
            <p className="max-w-2xl text-sm sm:text-base text-muted-foreground">
              Escolha um dos modos abaixo para começar. Ao final de qualquer conversa, você pode transformar as ideias em um plano estruturado direto para a viagem.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Bloco 1: Conversar sobre uma viagem específica */}
            <div className="flex flex-col justify-between rounded-3xl border border-primary/25 bg-gradient-to-br from-primary/5 via-card to-card p-5 shadow-soft transition hover:border-primary/50">
              <div className="space-y-3">
                <div className="inline-flex size-11 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                  <Compass className="size-5" />
                </div>
                <div className="space-y-1">
                  <h2 className="font-display text-xl font-semibold">Sobre uma viagem</h2>
                  <p className="text-xs sm:text-sm leading-relaxed text-muted-foreground">
                    Tire dúvidas, peça sugestões de passeios e restaurantes usando o contexto real de uma viagem já criada.
                  </p>
                </div>

                {trips.length > 0 ? (
                  <div className="space-y-2 pt-1">
                    {upcomingTrip && (
                      <button
                        type="button"
                        onClick={() => openTripChat(upcomingTrip.id)}
                        className="flex w-full items-center justify-between gap-2 rounded-2xl border border-primary/25 bg-background/80 px-3 py-2 text-left text-xs transition hover:border-primary hover:bg-primary/5"
                      >
                        <span className="min-w-0">
                          <span className="block text-[10px] font-semibold uppercase tracking-wider text-primary">
                            Próxima viagem
                          </span>
                          <span className="block truncate font-semibold text-foreground">{upcomingTrip.title}</span>
                          <span className="block text-[11px] text-muted-foreground">
                            {fmtDate(upcomingTrip.start_date, { day: "2-digit", month: "short" })}
                          </span>
                        </span>
                        <ArrowRight className="size-4 shrink-0 text-primary" />
                      </button>
                    )}

                    <Select value={hubTripId} onValueChange={setHubTripId}>
                      <SelectTrigger className="h-9 text-xs bg-background/80">
                        <SelectValue placeholder="Escolha outra viagem..." />
                      </SelectTrigger>
                      <SelectContent>
                        {trips.map((t) => (
                          <SelectItem key={t.id} value={t.id}>
                            {t.title}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ) : (
                  <p className="rounded-xl bg-secondary/50 px-3 py-2 text-xs text-muted-foreground">
                    Nenhuma viagem cadastrada ainda — use o bloco ao lado para criar com IA!
                  </p>
                )}
              </div>

              <Button
                type="button"
                className="mt-5 w-full rounded-full gap-1.5"
                disabled={!hubTripId || trips.length === 0}
                onClick={() => openTripChat(hubTripId)}
              >
                Conversar sobre viagem <ArrowRight className="size-4" />
              </Button>
            </div>

            {/* Bloco 2: Criar viagem com IA */}
            <div className="flex flex-col justify-between rounded-3xl border border-accent/35 bg-gradient-to-br from-accent/10 via-card to-card p-5 shadow-soft transition hover:border-accent/60">
              <div className="space-y-3">
                <div className="inline-flex size-11 items-center justify-center rounded-2xl bg-accent/20 text-accent-foreground">
                  <Wand2 className="size-5 text-accent" />
                </div>
                <div className="space-y-1">
                  <h2 className="font-display text-xl font-semibold">Criar viagem com IA</h2>
                  <p className="text-xs sm:text-sm leading-relaxed text-muted-foreground">
                    Defina destino, datas e estilo com ajuda da inteligência artificial e já monte o roteiro inicial guiado passo a passo.
                  </p>
                </div>
                <ul className="space-y-1.5 pt-1 text-xs text-muted-foreground">
                  <li className="flex items-center gap-1.5">
                    <MapPin className="size-3.5 text-accent shrink-0" />
                    Sugestões de passeios por dia
                  </li>
                  <li className="flex items-center gap-1.5">
                    <ListChecks className="size-3.5 text-accent shrink-0" />
                    Reservas, gastos e checklist guiados
                  </li>
                </ul>
              </div>

              <Button
                type="button"
                variant="hero"
                className="mt-5 w-full rounded-full gap-1.5"
                onClick={handleStartGuided}
              >
                <Wand2 className="size-4" />
                Criar viagem com IA
              </Button>
            </div>

            {/* Bloco 3: Outros assuntos de viagem */}
            <div className="flex flex-col justify-between rounded-3xl border border-border/80 bg-gradient-to-br from-secondary/40 via-card to-card p-5 shadow-soft transition hover:border-primary/40">
              <div className="space-y-3">
                <div className="inline-flex size-11 items-center justify-center rounded-2xl bg-secondary text-foreground">
                  <Globe2 className="size-5" />
                </div>
                <div className="space-y-1">
                  <h2 className="font-display text-xl font-semibold">Outros assuntos</h2>
                  <p className="text-xs sm:text-sm leading-relaxed text-muted-foreground">
                    Compare destinos, tire dúvidas de vistos, melhor época do ano ou ideias de férias — e depois salve tudo em uma viagem!
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <span className="rounded-full bg-background/80 px-2.5 py-0.5 text-[11px] text-muted-foreground border">
                    Destinos & clima
                  </span>
                  <span className="rounded-full bg-background/80 px-2.5 py-0.5 text-[11px] text-muted-foreground border">
                    Documentos
                  </span>
                  <span className="rounded-full bg-background/80 px-2.5 py-0.5 text-[11px] text-muted-foreground border">
                    Roteiros livres
                  </span>
                </div>
              </div>

              <Button
                type="button"
                variant="outline"
                className="mt-5 w-full rounded-full gap-1.5 bg-background/70"
                onClick={openGeneralChat}
              >
                Abrir conversa livre <ArrowRight className="size-4" />
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => {
                  setGuidedOpen(false);
                  setMode("hub");
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground transition"
              >
                <ArrowLeft className="size-3.5" />
                Trocar assunto
              </button>
              <h1 className="flex items-center gap-2 text-2xl sm:text-3xl font-semibold">
                <Sparkles className="size-6 text-accent" />
                {selectedTrip ? selectedTrip.title : "Outros assuntos de viagem"}
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              {mode === "trip" && (
                <Select value={tripId ?? "none"} onValueChange={(v) => setTripId(v === "none" ? undefined : v)}>
                  <SelectTrigger className="w-full sm:w-52">
                    <SelectValue placeholder="Sobre qual viagem?" />
                  </SelectTrigger>
                  <SelectContent>
                    {trips.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}

              {hasAssistantReply && (
                <Button
                  type="button"
                  variant="hero"
                  onClick={handleStructurePlan}
                  className="rounded-full gap-1.5 w-full sm:w-auto"
                >
                  <ListChecks className="size-4" />
                  Estruturar plano
                </Button>
              )}

              {isAdmin && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleStartGuided}
                  className="rounded-full gap-1.5 w-full sm:w-auto"
                >
                  <Wand2 className="size-4" />
                  {selectedTrip ? "Montar guiado" : "Criar viagem com IA"}
                </Button>
              )}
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
                <p className="font-display text-xl sm:text-2xl">
                  {selectedTrip
                    ? `Como posso ajudar em ${selectedTrip.main_destination || selectedTrip.title}?`
                    : "Sobre qual assunto de viagem você quer conversar?"}
                </p>
                <p className="mt-1.5 text-xs sm:text-sm text-muted-foreground">
                  Ao final da conversa, você poderá estruturar tudo em roteiro e checklist para salvar na viagem.
                </p>
                <div className="mt-4 sm:mt-6 flex flex-wrap justify-center gap-2">
                  {starterPrompts.map((p) => (
                    <button
                      key={p}
                      onClick={() => send(p)}
                      className="rounded-full border px-3 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm hover:border-primary hover:text-primary transition-colors"
                    >
                      {p}
                    </button>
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
              ),
            )}

            {busy && (
              <div className="flex items-center gap-2.5 w-fit rounded-2xl border border-border/70 bg-card px-4 py-3 text-xs sm:text-sm text-muted-foreground shadow-xs animate-pulse">
                <Sparkles className="size-4 text-accent animate-spin" />
                <span>Consultando a inteligência artificial…</span>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {hasAssistantReply && !busy && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-primary/25 bg-primary/5 px-4 py-2.5">
              <p className="text-xs sm:text-sm text-foreground">
                Gostou das ideias? Estruture esta conversa em atividades e checklist para salvar na viagem.
              </p>
              <Button
                type="button"
                size="sm"
                onClick={handleStructurePlan}
                className="rounded-full gap-1.5"
              >
                <Sparkles className="size-3.5" />
                Estruturar plano da conversa
              </Button>
            </div>
          )}

          <form
            className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] mt-4 flex items-end gap-2 rounded-3xl border bg-card p-2 shadow-soft md:bottom-4"
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
          >
            <Textarea
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send(input);
                }
              }}
              placeholder={
                selectedTrip
                  ? `Pergunte algo sobre ${selectedTrip.main_destination || selectedTrip.title}…`
                  : "Pergunte qualquer coisa sobre viagens…"
              }
              className="min-h-10 resize-none border-0 shadow-none focus-visible:ring-0 text-xs sm:text-sm"
            />
            <Button
              type="submit"
              size="icon"
              className="shrink-0 rounded-full"
              disabled={busy || !input.trim()}
              aria-label="Enviar"
            >
              <ArrowUp />
            </Button>
          </form>
        </>
      )}

      <ConversationPlanDialog
        open={planOpen}
        onOpenChange={setPlanOpen}
        loading={planLoading}
        plan={planData}
        error={planError}
        onRetry={handleStructurePlan}
        trips={trips}
        currentTripId={tripId}
        familyId={family?.id}
        isAdmin={isAdmin}
      />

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
