import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ExternalLink,
  Loader2,
  SkipForward,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { extractReservationFromDocument } from "@/lib/ai.functions";
import { CHECKLIST_CATEGORIES } from "@/lib/checklist-template";
import { prepareDocumentForOcr } from "@/lib/document-ocr";
import { uploadTripDocument } from "@/lib/documents";
import type { ExtractedItemData } from "@/lib/flight-ocr";
import { DOC_KINDS, EXPENSE_CATEGORIES, fmtLongDay, tripDays } from "@/lib/format";
import { GUIDED_TRIP_STEPS, nextGuidedStepIndex } from "@/lib/guided-trip-steps";
import { geocodeToGoogleMapsUrl } from "@/lib/maps-geocode";
import {
  HIDDEN_FROM_ITINERARY_TAG,
  applicableReservationValues,
  buildTimelineActivitiesForReservation,
  reservationFields,
  type ReservationKind,
} from "@/lib/reservation-fields";
import { cn } from "@/lib/utils";
import { ADD_ITEM_OPTIONS, type AddItemOptionId } from "@/components/trip/AddTripItemDialog";
import { AddressWithMapsFields } from "@/components/trip/AddressWithMapsFields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";

type TripSummary = {
  id: string;
  title: string;
  main_destination: string | null;
  start_date: string;
  end_date: string;
};

type Props = {
  trip: TripSummary;
  familyId?: string | undefined;
  onClose: () => void;
};

export function GuidedTripBuilder({ trip, familyId, onClose }: Props) {
  const qc = useQueryClient();
  const extractFn = useServerFn(extractReservationFromDocument);
  const days = tripDays(trip.start_date, trip.end_date);

  const [stepIdx, setStepIdx] = useState(0);
  const [counts, setCounts] = useState<Partial<Record<AddItemOptionId, number>>>({});
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrStatus, setOcrStatus] = useState("Lendo…");
  const [saving, setSaving] = useState(false);

  const [draft, setDraft] = useState<ExtractedItemData | null>(null);
  const [draftMapsUrl, setDraftMapsUrl] = useState("");
  const [draftFile, setDraftFile] = useState<File | null>(null);
  const [addToTimeline, setAddToTimeline] = useState(true);
  const [timelineDay, setTimelineDay] = useState<string>(days[0] ?? "__undated__");

  const isComplete = stepIdx >= GUIDED_TRIP_STEPS.length;
  const currentStep = GUIDED_TRIP_STEPS[stepIdx];
  const optionMeta = currentStep ? ADD_ITEM_OPTIONS.find((o) => o.id === currentStep.id) : undefined;
  const StepIcon = optionMeta?.icon ?? Sparkles;
  const resKind = optionMeta?.reservationKind;
  const resFields = resKind ? reservationFields(resKind) : null;

  function clearDraft() {
    setDraft(null);
    setDraftMapsUrl("");
    setDraftFile(null);
  }

  function goToStep(nextIdx: number) {
    clearDraft();
    setStepIdx(nextIdx);
    const nextStep = GUIDED_TRIP_STEPS[nextIdx];
    if (nextStep) {
      setAddToTimeline(nextStep.defaultTimeline);
    }
  }

  async function handleFileSelect(file: File | null) {
    if (!file || !currentStep) return;
    if (file.size > 25 * 1024 * 1024) {
      toast.error("Arquivo maior que 25 MB.");
      return;
    }

    setOcrLoading(true);
    setOcrStatus("Lendo arquivo…");
    try {
      const payload = await prepareDocumentForOcr(file, (msg) => setOcrStatus(msg));
      setOcrStatus("Analisando com IA…");
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};

      const res = await extractFn({
        data: {
          kind: currentStep.id,
          ...payload,
          tripYear: trip.start_date.slice(0, 4),
        },
        headers,
      });

      if (!res.ok) {
        toast.error(res.message);
        return;
      }

      const extracted = res.data;
      let mapsUrl = "";
      if (extracted.address) {
        const geo = await geocodeToGoogleMapsUrl(extracted.address, trip.main_destination);
        mapsUrl = geo.url;
      }

      setDraft(extracted);
      setDraftMapsUrl(mapsUrl);
      setDraftFile(file);
      setAddToTimeline(currentStep.defaultTimeline);
      setTimelineDay(extracted.date && days.includes(extracted.date) ? extracted.date : days[0] ?? "__undated__");
      toast.success("Dados extraídos! Valide abaixo e confirme para cadastrar.");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Falha ao ler arquivo.");
    } finally {
      setOcrLoading(false);
    }
  }

  async function handleConfirmDraft(e: React.FormEvent) {
    e.preventDefault();
    if (!draft || !currentStep || !familyId) return;

    setSaving(true);
    try {
      const id = currentStep.id;

      if (id === "atividade") {
        const isRoute = Boolean(draft.origin.trim() && draft.destination.trim());
        const finalTitle =
          draft.title.trim() || (isRoute ? `${draft.origin.trim()} → ${draft.destination.trim()}` : "");
        if (!finalTitle) {
          toast.error("Informe o título da atividade.");
          setSaving(false);
          return;
        }
        const targetDate = addToTimeline && timelineDay !== "__undated__" ? timelineDay : null;
        const notes = addToTimeline
          ? draft.notes.trim() || null
          : [draft.notes.trim(), HIDDEN_FROM_ITINERARY_TAG].filter(Boolean).join(" ");

        const { error } = await supabase.from("activities").insert({
          trip_id: trip.id,
          family_id: familyId,
          title: finalTitle,
          date: targetDate,
          time: addToTimeline && draft.time ? `${draft.time}:00` : null,
          location: isRoute
            ? `${draft.origin.trim()} → ${draft.destination.trim()}`
            : draft.location.trim() || null,
          estimated_cost: Number(draft.cost || 0),
          notes,
        });
        if (error) throw error;
        qc.invalidateQueries({ queryKey: ["activities", trip.id] });
      } else if (resKind) {
        if (!draft.title.trim()) {
          toast.error("Informe o título da reserva.");
          setSaving(false);
          return;
        }
        const values = applicableReservationValues(resKind, {
          provider: draft.provider,
          confirmation_code: draft.confirmation_code,
          ends_at: draft.ends_at,
          address: draft.address,
          maps_url: draftMapsUrl,
        });
        const { data: row, error } = await supabase
          .from("reservations")
          .insert({
            trip_id: trip.id,
            family_id: familyId,
            kind: resKind,
            title: draft.title.trim(),
            provider: values.provider.trim() || null,
            confirmation_code: values.confirmation_code.trim() || null,
            starts_at: draft.starts_at ? new Date(draft.starts_at).toISOString() : null,
            ends_at: values.ends_at ? new Date(values.ends_at).toISOString() : null,
            cost: Number(draft.cost || 0),
            address: values.address.trim() || null,
            maps_url: values.maps_url.trim() || null,
            notes: HIDDEN_FROM_ITINERARY_TAG,
          })
          .select("id")
          .single();
        if (error) throw error;

        if (draftFile) {
          const docKind = resKind === "seguro" ? "seguro" : "voucher";
          await uploadTripDocument({ familyId, tripId: trip.id, file: draftFile, kind: docKind, reservationId: row.id });
          qc.invalidateQueries({ queryKey: ["documents", trip.id] });
        }

        if (addToTimeline) {
          const entries = buildTimelineActivitiesForReservation({
            kind: resKind,
            title: draft.title,
            starts_at: draft.starts_at,
            ends_at: values.ends_at,
            provider: values.provider,
            confirmation_code: values.confirmation_code,
            address: values.address,
            cost: Number(draft.cost || 0),
            itineraryDay: "__from_start__",
          });
          const { error: actErr } = await supabase.from("activities").insert(
            entries.map((entry) => ({
              trip_id: trip.id,
              family_id: familyId,
              ...entry,
              notes: [entry.notes, `[ref:${row.id}]`].filter(Boolean).join(" "),
            })),
          );
          if (actErr) throw actErr;
          qc.invalidateQueries({ queryKey: ["activities", trip.id] });
        }
        qc.invalidateQueries({ queryKey: ["reservations", trip.id] });
      } else if (id === "gasto") {
        const desc = draft.description.trim() || draft.title.trim();
        const amt = Number(draft.amount || draft.cost || 0);
        if (!desc || amt <= 0) {
          toast.error("Informe descrição e valor do gasto.");
          setSaving(false);
          return;
        }
        const cat = draft.category in EXPENSE_CATEGORIES ? draft.category : "outros";
        const { error } = await supabase.from("expenses").insert({
          trip_id: trip.id,
          family_id: familyId,
          description: desc,
          category: cat,
          amount: amt,
          paid_by: draft.paid_by.trim() || null,
        });
        if (error) throw error;
        qc.invalidateQueries({ queryKey: ["expenses", trip.id] });
      } else if (id === "checklist") {
        if (!draft.title.trim()) {
          toast.error("Informe o item do checklist.");
          setSaving(false);
          return;
        }
        const cat = CHECKLIST_CATEGORIES.some((c) => c.id === draft.category)
          ? draft.category
          : CHECKLIST_CATEGORIES[0]?.id ?? "antes_viagem";
        const { error } = await supabase.from("checklist_items").insert({
          trip_id: trip.id,
          family_id: familyId,
          kind: cat,
          title: draft.title.trim(),
          owner_name: draft.owner_name.trim() || null,
        });
        if (error) throw error;
        qc.invalidateQueries({ queryKey: ["checklist_items", trip.id] });
      } else if (id === "documento") {
        if (!draftFile) {
          toast.error("Arquivo não encontrado.");
          setSaving(false);
          return;
        }
        const docKind = draft.doc_kind in DOC_KINDS ? draft.doc_kind : "voucher";
        await uploadTripDocument({ familyId, tripId: trip.id, file: draftFile, kind: docKind });
        qc.invalidateQueries({ queryKey: ["documents", trip.id] });
      } else if (id === "emergencia") {
        const name = draft.name.trim() || draft.title.trim();
        if (!name || !draft.phone.trim()) {
          toast.error("Informe nome e telefone do contato.");
          setSaving(false);
          return;
        }
        const { error } = await supabase.from("emergency_contacts").insert({
          trip_id: trip.id,
          family_id: familyId,
          name,
          phone: draft.phone.trim(),
          notes: draft.notes.trim() || null,
        });
        if (error) throw error;
        qc.invalidateQueries({ queryKey: ["emergency_contacts", trip.id] });
      }

      setCounts((prev) => ({ ...prev, [id]: (prev[id] ?? 0) + 1 }));
      toast.success(`${currentStep.label} cadastrado na viagem!`);
      clearDraft();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar item.");
    } finally {
      setSaving(false);
    }
  }

  const totalAdded = Object.values(counts).reduce((s, n) => s + (n ?? 0), 0);

  return (
    <section className="rounded-3xl border border-primary/30 bg-card p-4 sm:p-6 shadow-soft space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary">
            <Sparkles className="size-3.5" />
            Planejamento guiado · {trip.main_destination || trip.title}
          </div>
          <h2 className="font-display text-lg sm:text-xl font-semibold truncate">{trip.title}</h2>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={onClose} className="rounded-full gap-1">
          <X className="size-4" />
          Fechar
        </Button>
      </div>

      {/* Barra com os 12 elementos */}
      <div className="flex flex-wrap gap-1.5">
        {GUIDED_TRIP_STEPS.map((s, idx) => {
          const opt = ADD_ITEM_OPTIONS.find((o) => o.id === s.id);
          const Icon = opt?.icon ?? Sparkles;
          const cnt = counts[s.id] ?? 0;
          const isCurrent = idx === stepIdx;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => goToStep(idx)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition cursor-pointer",
                isCurrent
                  ? "border-primary bg-primary text-primary-foreground shadow-soft"
                  : cnt > 0
                    ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    : "border-border/70 bg-background text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="size-3.5 shrink-0" />
              <span>{s.label}</span>
              {cnt > 0 && (
                <span className="inline-flex size-4 items-center justify-center rounded-full bg-emerald-600 text-[10px] text-white">
                  {cnt}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {isComplete || !currentStep ? (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-5 text-center space-y-3">
          <CheckCircle2 className="mx-auto size-10 text-emerald-600" />
          <div className="space-y-1">
            <h3 className="text-lg font-semibold">Planejamento guiado concluído!</h3>
            <p className="text-sm text-muted-foreground">
              {totalAdded > 0
                ? `${totalAdded} ${totalAdded === 1 ? "item cadastrado" : "itens cadastrados"} na viagem.`
                : "Você pode voltar a qualquer etapa acima ou abrir a viagem para adicionar manualmente."}
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            <Button type="button" variant="outline" className="rounded-full" onClick={() => goToStep(0)}>
              Recomeçar etapas
            </Button>
            <Button asChild className="rounded-full gap-1.5">
              <Link to="/viagens/$id" params={{ id: trip.id }}>
                Abrir viagem na timeline
                <ExternalLink className="size-4" />
              </Link>
            </Button>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border bg-secondary/25 p-4 sm:p-5 space-y-4">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <StepIcon className="size-5" />
            </span>
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-xs font-medium text-muted-foreground">
                Etapa {stepIdx + 1} de {GUIDED_TRIP_STEPS.length} · {currentStep.label}
              </p>
              <p className="text-sm sm:text-base font-medium text-foreground">{currentStep.prompt}</p>
            </div>
          </div>

          {!draft ? (
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-primary px-4 py-2 text-xs sm:text-sm font-medium text-primary-foreground shadow-soft hover:bg-primary/90 transition-colors">
                {ocrLoading ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    {ocrStatus}
                  </>
                ) : (
                  <>
                    <Upload className="size-4" />
                    Anexar PDF ou imagem
                  </>
                )}
                <input
                  type="file"
                  accept=".pdf,image/*"
                  disabled={ocrLoading}
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    e.target.value = "";
                    void handleFileSelect(f);
                  }}
                />
              </label>

              <Button
                type="button"
                variant="outline"
                disabled={ocrLoading}
                onClick={() => goToStep(nextGuidedStepIndex(stepIdx))}
                className="rounded-full gap-1.5 text-xs sm:text-sm"
              >
                {(counts[currentStep.id] ?? 0) > 0 ? (
                  <>
                    Próximo item
                    <ArrowRight className="size-4" />
                  </>
                ) : (
                  <>
                    Pular {currentStep.label}
                    <SkipForward className="size-4" />
                  </>
                )}
              </Button>
            </div>
          ) : (
            <form onSubmit={handleConfirmDraft} className="rounded-2xl border bg-card p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-primary">
                  Prévia extraída de {draftFile?.name} — valide antes de cadastrar:
                </p>
                <button
                  type="button"
                  onClick={clearDraft}
                  className="text-xs text-muted-foreground hover:text-destructive"
                >
                  Descartar
                </button>
              </div>

              {resFields && (
                <div className="space-y-3">
                  <div className="space-y-1">
                    <Label>{resFields.title} *</Label>
                    <Input
                      required
                      value={draft.title}
                      onChange={(e) => setDraft((p) => (p ? { ...p, title: e.target.value } : p))}
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label>{resFields.start}</Label>
                      <Input
                        type="datetime-local"
                        value={draft.starts_at}
                        onChange={(e) => setDraft((p) => (p ? { ...p, starts_at: e.target.value } : p))}
                      />
                    </div>
                    {resFields.end && (
                      <div className="space-y-1">
                        <Label>{resFields.end}</Label>
                        <Input
                          type="datetime-local"
                          value={draft.ends_at}
                          onChange={(e) => setDraft((p) => (p ? { ...p, ends_at: e.target.value } : p))}
                        />
                      </div>
                    )}
                  </div>
                  {(resFields.provider || resFields.code) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {resFields.provider && (
                        <div className="space-y-1">
                          <Label>{resFields.provider}</Label>
                          <Input
                            value={draft.provider}
                            onChange={(e) => setDraft((p) => (p ? { ...p, provider: e.target.value } : p))}
                          />
                        </div>
                      )}
                      {resFields.code && (
                        <div className="space-y-1">
                          <Label>{resFields.code}</Label>
                          <Input
                            value={draft.confirmation_code}
                            onChange={(e) => setDraft((p) => (p ? { ...p, confirmation_code: e.target.value } : p))}
                          />
                        </div>
                      )}
                    </div>
                  )}
                  {resFields.address && (
                    <AddressWithMapsFields
                      addressLabel={resFields.address}
                      address={draft.address}
                      mapsUrl={draftMapsUrl}
                      onAddressChange={(v) => setDraft((p) => (p ? { ...p, address: v } : p))}
                      onMapsUrlChange={setDraftMapsUrl}
                      destinationHint={trip.main_destination}
                    />
                  )}
                  <div className="space-y-1">
                    <Label>Valor (R$)</Label>
                    <Input
                      type="number"
                      step="0.01"
                      value={draft.cost}
                      onChange={(e) => setDraft((p) => (p ? { ...p, cost: e.target.value } : p))}
                    />
                  </div>
                  <div className="flex items-center justify-between border-t pt-2.5">
                    <Label htmlFor="guided-timeline" className="text-sm cursor-pointer">
                      Vai para a timeline?
                    </Label>
                    <Switch id="guided-timeline" checked={addToTimeline} onCheckedChange={setAddToTimeline} />
                  </div>
                </div>
              )}

              {currentStep.id === "atividade" && (
                <div className="space-y-3">
                  <div className="space-y-1">
                    <Label>Título *</Label>
                    <Input
                      required
                      value={draft.title}
                      onChange={(e) => setDraft((p) => (p ? { ...p, title: e.target.value } : p))}
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label>Dia</Label>
                      <Select value={timelineDay} onValueChange={setTimelineDay}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__undated__">Sem data</SelectItem>
                          {days.map((d, idx) => (
                            <SelectItem key={d} value={d}>Dia {idx + 1} · {fmtLongDay(d)}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label>Horário</Label>
                      <Input
                        type="time"
                        value={draft.time}
                        onChange={(e) => setDraft((p) => (p ? { ...p, time: e.target.value } : p))}
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between border-t pt-2.5">
                    <Label htmlFor="guided-act-timeline" className="text-sm cursor-pointer">
                      Vai para a timeline?
                    </Label>
                    <Switch id="guided-act-timeline" checked={addToTimeline} onCheckedChange={setAddToTimeline} />
                  </div>
                </div>
              )}

              {currentStep.id === "gasto" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1 sm:col-span-2">
                    <Label>Descrição *</Label>
                    <Input
                      required
                      value={draft.description || draft.title}
                      onChange={(e) => setDraft((p) => (p ? { ...p, description: e.target.value } : p))}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Valor (R$) *</Label>
                    <Input
                      required
                      type="number"
                      step="0.01"
                      value={draft.amount || draft.cost}
                      onChange={(e) => setDraft((p) => (p ? { ...p, amount: e.target.value } : p))}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Categoria</Label>
                    <Select
                      value={draft.category in EXPENSE_CATEGORIES ? draft.category : "outros"}
                      onValueChange={(v) => setDraft((p) => (p ? { ...p, category: v } : p))}
                    >
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {Object.entries(EXPENSE_CATEGORIES).map(([k, v]) => (
                          <SelectItem key={k} value={k}>{v}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}

              {currentStep.id === "checklist" && (
                <div className="space-y-3">
                  <div className="space-y-1">
                    <Label>Item *</Label>
                    <Input
                      required
                      value={draft.title}
                      onChange={(e) => setDraft((p) => (p ? { ...p, title: e.target.value } : p))}
                    />
                  </div>
                </div>
              )}

              {currentStep.id === "documento" && (
                <div className="space-y-2">
                  <Label>Tipo do documento</Label>
                  <Select
                    value={draft.doc_kind in DOC_KINDS ? draft.doc_kind : "voucher"}
                    onValueChange={(v) => setDraft((p) => (p ? { ...p, doc_kind: v } : p))}
                  >
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {Object.entries(DOC_KINDS).map(([k, v]) => (
                        <SelectItem key={k} value={k}>{v}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              {currentStep.id === "emergencia" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label>Nome *</Label>
                    <Input
                      required
                      value={draft.name || draft.title}
                      onChange={(e) => setDraft((p) => (p ? { ...p, name: e.target.value } : p))}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Telefone *</Label>
                    <Input
                      required
                      value={draft.phone}
                      onChange={(e) => setDraft((p) => (p ? { ...p, phone: e.target.value } : p))}
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="ghost" onClick={clearDraft} disabled={saving}>
                  Cancelar
                </Button>
                <Button type="submit" className="rounded-full gap-1.5" disabled={saving}>
                  <Check className="size-4" />
                  {saving ? "Salvando…" : "Confirmar e cadastrar"}
                </Button>
              </div>
            </form>
          )}
        </div>
      )}
    </section>
  );
}
