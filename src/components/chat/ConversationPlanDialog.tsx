import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  Calendar,
  Check,
  CheckSquare,
  Copy,
  ExternalLink,
  Loader2,
  MapPin,
  PlusCircle,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { CHECKLIST_CATEGORIES } from "@/lib/checklist-template";
import { resolvePlanActivityDate, type ConversationTripPlan } from "@/lib/conversation-plan";
import { fmtDate } from "@/lib/format";
import { addDaysToIso } from "@/lib/trip-destinations";
import { notifyTripUpdated } from "@/lib/trip-notify";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export interface PlanTargetTrip {
  id: string;
  title: string;
  main_destination: string | null;
  start_date: string;
  end_date: string;
  description?: string | null;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  loading: boolean;
  plan: ConversationTripPlan | null;
  error: string | null;
  onRetry: () => void;
  trips: PlanTargetTrip[];
  currentTripId?: string;
  familyId?: string;
  isAdmin: boolean;
}

function defaultFutureDates(days: number) {
  const start = new Date();
  start.setDate(start.getDate() + 14);
  const startIso = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, "0")}-${String(start.getDate()).padStart(2, "0")}`;
  const endIso = addDaysToIso(startIso, Math.max(1, days - 1));
  return { startIso, endIso };
}

export function ConversationPlanDialog({
  open,
  onOpenChange,
  loading,
  plan,
  error,
  onRetry,
  trips,
  currentTripId,
  familyId,
  isAdmin,
}: Props) {
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [targetMode, setTargetMode] = useState<"existing" | "new">(currentTripId || trips.length > 0 ? "existing" : "new");
  const [selectedTripId, setSelectedTripId] = useState<string>(currentTripId || trips[0]?.id || "");
  const [newTrip, setNewTrip] = useState({ title: "", destination: "", start_date: "", end_date: "" });
  const [selectedActIdx, setSelectedActIdx] = useState<number[]>([]);
  const [selectedChkIdx, setSelectedChkIdx] = useState<number[]>([]);
  const [includeNotes, setIncludeNotes] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedTripId, setSavedTripId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setSavedTripId(null);
      return;
    }
    if (currentTripId) {
      setTargetMode("existing");
      setSelectedTripId(currentTripId);
    } else if (trips.length > 0 && !selectedTripId) {
      setTargetMode("existing");
      setSelectedTripId(trips[0].id);
    } else if (trips.length === 0) {
      setTargetMode("new");
    }
  }, [open, currentTripId, trips, selectedTripId]);

  useEffect(() => {
    if (!plan) return;
    setSelectedActIdx(plan.activities.map((_, i) => i));
    setSelectedChkIdx(plan.checklistItems.map((_, i) => i));
    setIncludeNotes(Boolean(plan.generalNotes.trim()));
    const { startIso, endIso } = defaultFutureDates(plan.suggestedTrip.suggestedDays || 4);
    setNewTrip({
      title: plan.suggestedTrip.title || (plan.suggestedTrip.destination ? `Viagem para ${plan.suggestedTrip.destination}` : ""),
      destination: plan.suggestedTrip.destination || "",
      start_date: startIso,
      end_date: endIso,
    });
  }, [plan]);

  const categoryNameMap = useMemo(
    () => new Map(CHECKLIST_CATEGORIES.map((c) => [c.id, c.name])),
    [],
  );

  const selectedTrip = trips.find((t) => t.id === selectedTripId);

  function toggleIdx(list: number[], setList: (next: number[]) => void, idx: number) {
    setList(list.includes(idx) ? list.filter((i) => i !== idx) : [...list, idx]);
  }

  function handleCopyPlan() {
    if (!plan) return;
    const lines: string[] = [];
    if (plan.summary) lines.push(`Resumo: ${plan.summary}`, "");
    if (plan.activities.length > 0) {
      lines.push("Roteiro sugerido:");
      plan.activities.forEach((a) => {
        const dayTag = a.dayOffset !== null && a.dayOffset !== undefined ? `Dia ${a.dayOffset + 1}` : "Ideia";
        lines.push(`- [${dayTag}] ${a.time ? `${a.time} · ` : ""}${a.title}${a.location ? ` (${a.location})` : ""}`);
      });
      lines.push("");
    }
    if (plan.checklistItems.length > 0) {
      lines.push("Checklist:");
      plan.checklistItems.forEach((c) => lines.push(`- ${c.title}`));
      lines.push("");
    }
    if (plan.generalNotes) lines.push(`Observações: ${plan.generalNotes}`);
    navigator.clipboard.writeText(lines.join("\n"));
    toast.success("Plano copiado!");
  }

  async function handleSaveToTrip() {
    if (!plan || !familyId || !isAdmin) return;
    setSaving(true);
    try {
      let targetId = selectedTripId;
      let startDate = selectedTrip?.start_date || "";
      let endDate = selectedTrip?.end_date || "";
      let existingDesc = selectedTrip?.description || "";

      if (targetMode === "new") {
        if (!newTrip.title.trim() || !newTrip.start_date || !newTrip.end_date) {
          toast.error("Preencha nome, ida e volta para criar a viagem.");
          setSaving(false);
          return;
        }
        if (newTrip.end_date < newTrip.start_date) {
          toast.error("A data de volta precisa ser depois da ida.");
          setSaving(false);
          return;
        }
        const { data: created, error: createErr } = await supabase
          .from("trips")
          .insert({
            family_id: familyId,
            title: newTrip.title.trim(),
            main_destination: newTrip.destination.trim() || null,
            start_date: newTrip.start_date,
            end_date: newTrip.end_date,
            category: "ferias",
            budget: 0,
            description: includeNotes && plan.generalNotes.trim() ? plan.generalNotes.trim() : null,
          })
          .select("id, start_date, end_date, description")
          .single();
        if (createErr) throw createErr;
        targetId = created.id;
        startDate = created.start_date;
        endDate = created.end_date;
        existingDesc = created.description || "";
        qc.invalidateQueries({ queryKey: ["trips"] });
      } else {
        if (!targetId) {
          toast.error("Selecione uma viagem de destino.");
          setSaving(false);
          return;
        }
        if (includeNotes && plan.generalNotes.trim()) {
          const mergedDesc = [existingDesc.trim(), plan.generalNotes.trim()].filter(Boolean).join("\n\n");
          await supabase.from("trips").update({ description: mergedDesc }).eq("id", targetId);
          qc.invalidateQueries({ queryKey: ["trips"] });
        }
      }

      const chosenActivities = plan.activities.filter((_, i) => selectedActIdx.includes(i));
      if (chosenActivities.length > 0) {
        const rows = chosenActivities.map((a) => ({
          trip_id: targetId,
          family_id: familyId,
          title: a.title,
          date: resolvePlanActivityDate(startDate, endDate, a.dayOffset),
          time: a.time ? `${a.time}:00` : null,
          location: a.location || null,
          estimated_cost: Number(a.estimated_cost || 0),
          notes: a.notes || null,
        }));
        const { error: actErr } = await supabase.from("activities").insert(rows);
        if (actErr) throw actErr;
        qc.invalidateQueries({ queryKey: ["activities", targetId] });
      }

      const chosenChecklist = plan.checklistItems.filter((_, i) => selectedChkIdx.includes(i));
      if (chosenChecklist.length > 0) {
        const rows = chosenChecklist.map((c) => ({
          trip_id: targetId,
          family_id: familyId,
          kind: c.kind,
          title: c.title,
          owner_name: null,
        }));
        const { error: chkErr } = await supabase.from("checklist_items").insert(rows);
        if (chkErr) throw chkErr;
        qc.invalidateQueries({ queryKey: ["checklist_items", targetId] });
      }

      void notifyTripUpdated(
        targetId,
        `Plano da conversa com IA inserido (${chosenActivities.length} atividades, ${chosenChecklist.length} itens de checklist)`,
      );

      setSavedTripId(targetId);
      toast.success("Plano inserido na viagem com sucesso!");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar plano na viagem.");
    } finally {
      setSaving(false);
    }
  }

  const totalSelected = selectedActIdx.length + selectedChkIdx.length + (includeNotes && plan?.generalNotes ? 1 : 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-1.5rem)] sm:max-w-2xl max-h-[88dvh] overflow-y-auto overflow-x-hidden p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-display text-xl sm:text-2xl">
            <Sparkles className="size-5 text-accent" />
            Plano estruturado da conversa
          </DialogTitle>
        </DialogHeader>

        {loading ? (
          <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
            <Loader2 className="size-8 animate-spin text-primary" />
            <p className="text-sm font-medium">Organizando ideias, roteiro e checklist…</p>
            <p className="text-xs text-muted-foreground max-w-sm">
              A IA está estruturando tudo em itens prontos para você revisar e salvar na viagem.
            </p>
          </div>
        ) : error ? (
          <div className="space-y-4 rounded-2xl border border-destructive/30 bg-destructive/5 p-5 text-center">
            <p className="text-sm text-destructive">{error}</p>
            <Button type="button" variant="outline" onClick={onRetry} className="rounded-full">
              Tentar novamente
            </Button>
          </div>
        ) : savedTripId ? (
          <div className="space-y-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-6 text-center">
            <div className="mx-auto inline-flex size-12 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <Check className="size-6" />
            </div>
            <div className="space-y-1">
              <h3 className="text-lg font-semibold">Tudo salvo na viagem!</h3>
              <p className="text-sm text-muted-foreground">
                As atividades e os itens de checklist selecionados já estão no planejamento.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <Button
                type="button"
                className="rounded-full gap-1.5"
                onClick={() => {
                  onOpenChange(false);
                  navigate({ to: "/viagens/$id", params: { id: savedTripId } });
                }}
              >
                Abrir viagem <ExternalLink className="size-4" />
              </Button>
              <Button type="button" variant="outline" className="rounded-full" onClick={() => onOpenChange(false)}>
                Continuar no chat
              </Button>
            </div>
          </div>
        ) : plan ? (
          <div className="space-y-5">
            {plan.summary && (
              <div className="rounded-2xl border bg-secondary/30 p-3.5 text-sm leading-relaxed text-foreground">
                {plan.summary}
              </div>
            )}

            {isAdmin && (
              <div className="space-y-3 rounded-2xl border bg-card p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label className="text-sm font-semibold">Onde inserir este plano?</Label>
                  <div className="inline-flex rounded-full border bg-secondary/40 p-0.5 text-xs">
                    {trips.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setTargetMode("existing")}
                        className={`rounded-full px-3 py-1 font-medium transition ${
                          targetMode === "existing" ? "bg-background shadow-xs text-foreground" : "text-muted-foreground"
                        }`}
                      >
                        Viagem existente
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setTargetMode("new")}
                      className={`inline-flex items-center gap-1 rounded-full px-3 py-1 font-medium transition ${
                        targetMode === "new" ? "bg-background shadow-xs text-foreground" : "text-muted-foreground"
                      }`}
                    >
                      <PlusCircle className="size-3.5" />
                      Criar nova viagem
                    </button>
                  </div>
                </div>

                {targetMode === "existing" ? (
                  <Select value={selectedTripId} onValueChange={setSelectedTripId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Escolha a viagem..." />
                    </SelectTrigger>
                    <SelectContent>
                      {trips.map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          {t.title} ({fmtDate(t.start_date, { day: "2-digit", month: "short" })})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <Label className="text-xs">Nome da viagem</Label>
                      <Input
                        value={newTrip.title}
                        onChange={(e) => setNewTrip((p) => ({ ...p, title: e.target.value }))}
                        placeholder="Ex.: Férias em Gramado"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Destino</Label>
                      <Input
                        value={newTrip.destination}
                        onChange={(e) => setNewTrip((p) => ({ ...p, destination: e.target.value }))}
                        placeholder="Ex.: Gramado, RS"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Ida</Label>
                      <Input
                        type="date"
                        value={newTrip.start_date}
                        onChange={(e) => setNewTrip((p) => ({ ...p, start_date: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Volta</Label>
                      <Input
                        type="date"
                        value={newTrip.end_date}
                        onChange={(e) => setNewTrip((p) => ({ ...p, end_date: e.target.value }))}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {plan.activities.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="flex items-center gap-1.5 text-sm font-semibold">
                    <Calendar className="size-4 text-primary" />
                    Passeios e atividades ({selectedActIdx.length}/{plan.activities.length})
                  </h4>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedActIdx(
                        selectedActIdx.length === plan.activities.length ? [] : plan.activities.map((_, i) => i),
                      )
                    }
                    className="text-xs text-primary hover:underline"
                  >
                    {selectedActIdx.length === plan.activities.length ? "Desmarcar tudo" : "Marcar tudo"}
                  </button>
                </div>
                <div className="space-y-1.5">
                  {plan.activities.map((act, idx) => {
                    const checked = selectedActIdx.includes(idx);
                    return (
                      <label
                        key={`${act.title}-${idx}`}
                        className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border/70 bg-card p-2.5 transition hover:border-primary/40"
                      >
                        <Checkbox
                          checked={checked}
                          onCheckedChange={() => toggleIdx(selectedActIdx, setSelectedActIdx, idx)}
                          className="mt-0.5"
                        />
                        <div className="min-w-0 flex-1 space-y-0.5 text-xs">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                              {act.dayOffset !== null && act.dayOffset !== undefined
                                ? `Dia ${act.dayOffset + 1}`
                                : "Ideia sem data"}
                            </span>
                            {act.time && <span className="font-medium text-muted-foreground">{act.time}</span>}
                            <span className="font-semibold text-foreground">{act.title}</span>
                          </div>
                          {act.location && (
                            <p className="flex items-center gap-1 text-muted-foreground">
                              <MapPin className="size-3 shrink-0" />
                              {act.location}
                            </p>
                          )}
                          {act.notes && <p className="text-muted-foreground">{act.notes}</p>}
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {plan.checklistItems.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="flex items-center gap-1.5 text-sm font-semibold">
                    <CheckSquare className="size-4 text-primary" />
                    Checklist e preparativos ({selectedChkIdx.length}/{plan.checklistItems.length})
                  </h4>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedChkIdx(
                        selectedChkIdx.length === plan.checklistItems.length
                          ? []
                          : plan.checklistItems.map((_, i) => i),
                      )
                    }
                    className="text-xs text-primary hover:underline"
                  >
                    {selectedChkIdx.length === plan.checklistItems.length ? "Desmarcar tudo" : "Marcar tudo"}
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {plan.checklistItems.map((item, idx) => (
                    <label
                      key={`${item.title}-${idx}`}
                      className="flex cursor-pointer items-center gap-2 rounded-xl border border-border/70 bg-card p-2.5 text-xs transition hover:border-primary/40"
                    >
                      <Checkbox
                        checked={selectedChkIdx.includes(idx)}
                        onCheckedChange={() => toggleIdx(selectedChkIdx, setSelectedChkIdx, idx)}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="font-medium text-foreground truncate">{item.title}</div>
                        <div className="text-[11px] text-muted-foreground">
                          {categoryNameMap.get(item.kind) || item.kind}
                        </div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>
            )}

            {plan.generalNotes && (
              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border/70 bg-secondary/20 p-3 text-xs">
                <Checkbox
                  checked={includeNotes}
                  onCheckedChange={(v) => setIncludeNotes(Boolean(v))}
                  className="mt-0.5"
                />
                <div className="space-y-0.5">
                  <div className="font-semibold text-foreground">Adicionar observações gerais à viagem</div>
                  <p className="text-muted-foreground leading-relaxed">{plan.generalNotes}</p>
                </div>
              </label>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={handleCopyPlan} className="rounded-full gap-1.5">
                <Copy className="size-3.5" />
                Copiar resumo
              </Button>
              {isAdmin ? (
                <Button
                  type="button"
                  onClick={handleSaveToTrip}
                  disabled={saving || totalSelected === 0}
                  className="rounded-full gap-1.5"
                >
                  {saving ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
                  {saving
                    ? "Inserindo na viagem…"
                    : targetMode === "new"
                      ? "Criar viagem e inserir plano"
                      : "Inserir na viagem selecionada"}
                </Button>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Perfil convidado: copie o resumo para compartilhar com os administradores da família.
                </p>
              )}
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
