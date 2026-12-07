import { useState } from "react";
import { Bed, Car, Bus, Plane, Ticket, Shield, Utensils, Trash2, Plus, MapPin, Paperclip, CalendarPlus, Pencil } from "lucide-react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useTripMutations, useTripRows } from "@/lib/trip-data";
import { EXPENSE_CATEGORIES, RESERVATION_KINDS, brl, fmtDate, fmtLongDay, tripDays } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import {
  HIDDEN_FROM_ITINERARY_TAG,
  applicableReservationValues,
  cleanReservationNotes,
  reservationFields,
  type ReservationKind,
} from "@/lib/reservation-fields";
import { DocumentPreviewModal, type PreviewDocument } from "@/components/trip/DocumentPreviewModal";
import { createDocumentPreviewUrls, uploadTripDocument } from "@/lib/documents";

type Props = { tripId: string; familyId?: string | undefined };
type ReservationsTabProps = Props & {
  kind?: ReservationKind;
  kinds?: ReservationKind[];
  sectionLabel?: string;
  addLabel?: string;
  tripStart?: string;
  tripEnd?: string;
};

const kindIcon: Record<string, typeof Bed> = { hospedagem: Bed, voo: Plane, onibus: Bus, carro: Car, restaurante: Utensils, ingresso: Ticket, seguro: Shield };

function isoToLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return fmtDate(iso);
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function ReservationsTab({ tripId, familyId, kind, kinds, sectionLabel, addLabel, tripStart, tripEnd }: ReservationsTabProps) {
  const { data = [] } = useTripRows("reservations", tripId);
  const m = useTripMutations("reservations", tripId, familyId);
  const { data: docs = [] } = useTripRows("documents", tripId);
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<PreviewDocument | null>(null);
  const [editingRes, setEditingRes] = useState<(typeof data)[number] | null>(null);
  const [editResForm, setEditResForm] = useState({
    kind: "hospedagem" as ReservationKind,
    title: "",
    provider: "",
    confirmation_code: "",
    starts_at: "",
    ends_at: "",
    cost: "",
    address: "",
    maps_url: "",
    paid: false,
  });
  const [editSaving, setEditSaving] = useState(false);

  function openEditRes(r: (typeof data)[number]) {
    setEditingRes(r);
    setEditResForm({
      kind: r.kind as ReservationKind,
      title: r.title || "",
      provider: r.provider || "",
      confirmation_code: r.confirmation_code || "",
      starts_at: isoToLocalInput(r.starts_at),
      ends_at: isoToLocalInput(r.ends_at),
      cost: r.cost && Number(r.cost) > 0 ? String(r.cost) : "",
      address: r.address || "",
      maps_url: r.maps_url || "",
      paid: Boolean(r.paid),
    });
  }

  async function saveEditRes(e: React.FormEvent) {
    e.preventDefault();
    if (!editingRes) return;
    if (!editResForm.title.trim()) {
      toast.error("Informe o título da reserva.");
      return;
    }
    setEditSaving(true);
    try {
      const values = applicableReservationValues(editResForm.kind, editResForm);
      await m.update.mutateAsync({
        id: editingRes.id,
        title: editResForm.title.trim(),
        provider: values.provider.trim() || null,
        confirmation_code: values.confirmation_code.trim() || null,
        starts_at: editResForm.starts_at ? new Date(editResForm.starts_at).toISOString() : null,
        ends_at: values.ends_at ? new Date(values.ends_at).toISOString() : null,
        cost: Number(editResForm.cost || 0),
        address: values.address.trim() || null,
        maps_url: values.maps_url.trim() || null,
        paid: editResForm.paid,
      });
      toast.success("Reserva atualizada!");
      setEditingRes(null);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao atualizar reserva.");
    } finally {
      setEditSaving(false);
    }
  }
  const allowedKinds = kinds && kinds.length > 0 ? kinds : kind ? [kind] : undefined;
  const [kindFilter, setKindFilter] = useState<ReservationKind | "all">("all");
  const initialKind: ReservationKind = allowedKinds?.[0] ?? "hospedagem";
  const defaultFields = reservationFields(initialKind);
  const [f, setF] = useState({ kind: initialKind, title: "", provider: "", starts_at: "", ends_at: "", confirmation_code: "", cost: "", address: "", maps_url: "" });
  const [addToItinerary, setAddToItinerary] = useState(defaultFields.defaultAddToItinerary);
  const [itineraryDay, setItineraryDay] = useState("__from_start__");
  const fields = reservationFields(f.kind);
  const days = tripStart && tripEnd ? tripDays(tripStart, tripEnd) : [];

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (nextOpen) {
      const k: ReservationKind =
        kindFilter !== "all" && allowedKinds?.includes(kindFilter)
          ? kindFilter
          : allowedKinds?.[0] ?? "hospedagem";
      const kf = reservationFields(k);
      setF({ kind: k, title: "", provider: "", starts_at: "", ends_at: "", confirmation_code: "", cost: "", address: "", maps_url: "" });
      setAddToItinerary(kf.defaultAddToItinerary);
      setItineraryDay("__from_start__");
      setFiles([]);
    }
  }

  async function attach(reservationId: string, list: File[]) {
    if (!familyId) return;
    const kind = f.kind === "seguro" ? "seguro" : "voucher";
    for (const file of list) {
      if (file.size > 25 * 1024 * 1024) { toast.error(`${file.name}: maior que 25 MB`); continue; }
      try {
        await uploadTripDocument({ familyId, tripId, file, kind, reservationId });
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Falha ao anexar arquivo");
      }
    }
    qc.invalidateQueries({ queryKey: ["documents", tripId] });
  }

  async function openDoc(doc: { file_path: string; title: string; file_name: string }) {
    try {
      setPreviewDoc(await createDocumentPreviewUrls(doc));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao abrir arquivo");
    }
  }

  async function save() {
    if (!familyId) return;
    setSaving(true);
    const values = applicableReservationValues(f.kind, f);
    // Marcamos com tag oculta para evitar duplicidade com a activity criada ou respeitar "Não adicionar ao roteiro"
    const notesValue = HIDDEN_FROM_ITINERARY_TAG;
    const { data: row, error } = await supabase.from("reservations").insert({
      trip_id: tripId, family_id: familyId, kind: values.kind, title: values.title, provider: values.provider || null,
      starts_at: values.starts_at ? new Date(values.starts_at).toISOString() : null, ends_at: values.ends_at ? new Date(values.ends_at).toISOString() : null,
      confirmation_code: values.confirmation_code || null, cost: Number(values.cost || 0), address: values.address || null, maps_url: values.maps_url || null,
      notes: notesValue,
    }).select("id").single();
    if (error) { toast.error(error.message); setSaving(false); return; }
    if (files.length) await attach(row.id, files);

    if (addToItinerary) {
      let actDate: string | null = null;
      let actTime: string | null = null;
      if (values.starts_at && values.starts_at.includes("T")) {
        const [dPart, tPart] = values.starts_at.split("T");
        actDate = dPart || null;
        actTime = tPart ? `${tPart.slice(0, 5)}:00` : null;
      }
      if (itineraryDay === "__undated__") {
        actDate = null;
      } else if (itineraryDay !== "__from_start__") {
        actDate = itineraryDay;
      }
      const noteParts = [
        values.provider ? `${fields.provider}: ${values.provider}` : null,
        values.confirmation_code ? `Cód. ${values.confirmation_code}` : null,
      ].filter(Boolean);
      const { error: actErr } = await supabase.from("activities").insert({
        trip_id: tripId,
        family_id: familyId,
        title: values.title,
        date: actDate,
        time: actTime,
        location: values.address || null,
        estimated_cost: Number(values.cost || 0),
        notes: noteParts.length ? noteParts.join(" · ") : null,
      });
      if (actErr) toast.error(`Salvo, mas falhou ao adicionar ao roteiro: ${actErr.message}`);
      qc.invalidateQueries({ queryKey: ["activities", tripId] });
    }

    qc.invalidateQueries({ queryKey: ["reservations", tripId] });
    setSaving(false); setOpen(false); setFiles([]);
    setF({ kind: initialKind, title: "", provider: "", starts_at: "", ends_at: "", confirmation_code: "", cost: "", address: "", maps_url: "" });
    toast.success(addToItinerary ? `${fields.tabLabel} salvo e adicionado ao roteiro` : `${fields.tabLabel} salvo`);
  }
  const bySection = allowedKinds ? data.filter((r) => allowedKinds.includes(r.kind as ReservationKind)) : data;
  const filtered = kindFilter !== "all" ? bySection.filter((r) => r.kind === kindFilter) : bySection;
  const sorted = [...filtered].sort((a, b) => (a.starts_at ?? "z").localeCompare(b.starts_at ?? "z"));
  const isSingleKind = allowedKinds?.length === 1;
  const selectOptions = allowedKinds ?? (Object.keys(RESERVATION_KINDS) as ReservationKind[]);
  const triggerText = addLabel ?? (isSingleKind ? reservationFields(allowedKinds[0]).buttonLabel : "Nova reserva");
  const dialogHeaderText = isSingleKind ? reservationFields(allowedKinds[0]).modalTitle : addLabel ?? "Nova reserva";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {allowedKinds && allowedKinds.length > 1 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={kindFilter === "all" ? "default" : "outline"}
              className="h-8 rounded-full text-xs"
              onClick={() => setKindFilter("all")}
            >
              Todos ({bySection.length})
            </Button>
            {allowedKinds.map((k) => {
              const Icon = kindIcon[k] ?? Ticket;
              const cnt = bySection.filter((r) => r.kind === k).length;
              return (
                <Button
                  key={k}
                  type="button"
                  size="sm"
                  variant={kindFilter === k ? "default" : "outline"}
                  className="h-8 rounded-full text-xs gap-1.5"
                  onClick={() => setKindFilter(k)}
                >
                  <Icon className="size-3.5" />
                  <span>{RESERVATION_KINDS[k]}</span>
                  {cnt > 0 && <span className="opacity-75">({cnt})</span>}
                </Button>
              );
            })}
          </div>
        ) : (
          <div />
        )}
        <Dialog open={open} onOpenChange={handleOpenChange}>
          <DialogTrigger asChild><Button className="rounded-full"><Plus /> {triggerText}</Button></DialogTrigger>
          <DialogContent className="w-[calc(100vw-1.5rem)] sm:max-w-lg max-h-[88dvh] overflow-y-auto p-4 sm:p-6">
            <DialogHeader><DialogTitle className="font-display text-xl sm:text-2xl">{dialogHeaderText}</DialogTitle></DialogHeader>
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                save();
              }}
            >
              {!isSingleKind && (
                <Select value={f.kind} onValueChange={(v) => {
                  const nextKind = v as ReservationKind;
                  setF(applicableReservationValues(nextKind, { ...f, kind: nextKind }));
                  setAddToItinerary(reservationFields(nextKind).defaultAddToItinerary);
                }}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{selectOptions.map((k) => <SelectItem key={k} value={k}>{RESERVATION_KINDS[k]}</SelectItem>)}</SelectContent>
                </Select>
              )}
              <div className="space-y-1.5"><Label htmlFor="reservation-title">{fields.title}</Label><Input id="reservation-title" required placeholder={fields.placeholder} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></div>
              {(fields.provider || fields.code) && <div className="grid gap-3 sm:grid-cols-2">
                {fields.provider && <div className="space-y-1.5"><Label htmlFor="reservation-provider">{fields.provider}</Label><Input id="reservation-provider" value={f.provider} onChange={(e) => setF({ ...f, provider: e.target.value })} /></div>}
                {fields.code && <div className="space-y-1.5"><Label htmlFor="reservation-code">{fields.code}</Label><Input id="reservation-code" value={f.confirmation_code} onChange={(e) => setF({ ...f, confirmation_code: e.target.value })} /></div>}
              </div>}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="min-w-0 space-y-1.5"><Label htmlFor="reservation-start">{fields.start}</Label><Input id="reservation-start" type="datetime-local" value={f.starts_at} onChange={(e) => setF({ ...f, starts_at: e.target.value })} /></div>
                {fields.end && <div className="min-w-0 space-y-1.5"><Label htmlFor="reservation-end">{fields.end}</Label><Input id="reservation-end" type="datetime-local" value={f.ends_at} onChange={(e) => setF({ ...f, ends_at: e.target.value })} /></div>}
              </div>
              <div className="space-y-1.5"><Label>Valor (R$)</Label><Input type="number" min="0" step="0.01" value={f.cost} onChange={(e) => setF({ ...f, cost: e.target.value })} /></div>
              {fields.address && <>
                <div className="space-y-1.5"><Label htmlFor="reservation-address">{fields.address}</Label><Input id="reservation-address" placeholder="Rua, número, cidade" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></div>
                <div className="space-y-1.5"><Label htmlFor="reservation-maps">Link do Google Maps (opcional)</Label><Input id="reservation-maps" type="url" placeholder="https://maps.app.goo.gl/..." value={f.maps_url} onChange={(e) => setF({ ...f, maps_url: e.target.value })} /></div>
              </>}
              <div className="space-y-1.5">
                <Label>Anexos (vouchers, comprovantes…)</Label>
                <Input type="file" multiple accept=".pdf,image/*" onChange={(e) => setFiles(Array.from(e.target.files ?? []))} />
                {files.length > 0 && <p className="text-xs text-muted-foreground">{files.length} arquivo(s) selecionado(s)</p>}
              </div>

              {/* Pergunta explícita: Adicionar ao roteiro da viagem? */}
              <div className="rounded-xl border border-border/70 bg-muted/40 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <Label htmlFor="add-to-itinerary" className="flex items-center gap-1.5 text-sm font-medium cursor-pointer">
                      <CalendarPlus className="size-4 text-primary" />
                      Adicionar ao roteiro da viagem?
                    </Label>
                    <p className="text-[11px] text-muted-foreground">
                      Inclui este item na programação diária ou em Ideias sem data.
                    </p>
                  </div>
                  <Switch
                    id="add-to-itinerary"
                    checked={addToItinerary}
                    onCheckedChange={setAddToItinerary}
                  />
                </div>
                {addToItinerary && (
                  <div className="space-y-1.5 pt-1 border-t border-border/50">
                    <Label htmlFor="itinerary-day-select" className="text-xs">Dia no roteiro</Label>
                    <Select value={itineraryDay} onValueChange={setItineraryDay}>
                      <SelectTrigger id="itinerary-day-select" className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__from_start__">
                          {f.starts_at ? `Usar data informada (${f.starts_at.split("T")[0]})` : "Ideias sem data (se não houver data)"}
                        </SelectItem>
                        {days.map((day, idx) => (
                          <SelectItem key={day} value={day}>
                            Dia {idx + 1} · {fmtLongDay(day)}
                          </SelectItem>
                        ))}
                        <SelectItem value="__undated__">Ideias sem data definida</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>

              <Button type="submit" disabled={saving} className="w-full rounded-full">{saving ? "Salvando…" : `Salvar ${fields.tabLabel.toLowerCase()}`}</Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>
      {sorted.length === 0 && (
        <p className="rounded-2xl border border-dashed p-10 text-center text-muted-foreground">
          {sectionLabel
            ? `Nenhum registro de ${sectionLabel.toLowerCase()} cadastrado ainda.`
            : isSingleKind
              ? `Nenhum registro de ${fields.tabLabel.toLowerCase()} cadastrado ainda.`
              : "Hotéis, voos, carros e ingressos aparecem aqui em ordem."}
        </p>
      )}
      {sorted.map((r) => {
        const Icon = kindIcon[r.kind] ?? Ticket;
        return (
          <div key={r.id} className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-4 rounded-2xl border bg-card p-4 shadow-soft">
            <div className="flex items-start gap-3 sm:gap-4 min-w-0 flex-1 w-full sm:w-auto">
              <div className="flex size-10 sm:size-11 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary"><Icon className="size-5" /></div>
              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => openEditRes(r)}
                  className="text-left font-semibold text-sm sm:text-base leading-snug hover:text-primary transition-colors cursor-pointer"
                >
                  {r.title}
                </button>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {RESERVATION_KINDS[r.kind]}{r.provider ? ` · ${r.provider}` : ""}
                  {r.starts_at ? ` · ${fmtDateTime(r.starts_at)}` : ""}{r.ends_at ? ` – ${fmtDateTime(r.ends_at)}` : ""}
                  {r.confirmation_code ? ` · Cód. ${r.confirmation_code}` : ""}
                </p>
                {(r.address || r.maps_url) && (
                  <a target="_blank" rel="noreferrer" href={mapsHref(r)} className="mt-1 flex items-center gap-1 text-xs text-primary hover:underline">
                    <MapPin className="size-3 shrink-0" /><span className="truncate">{r.address || "Ver no Google Maps"}</span>
                  </a>
                )}
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  {docs.filter((d) => d.reservation_id === r.id).map((d) => (
                    <button key={d.id} onClick={() => openDoc(d)} className="flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-xs hover:bg-muted">
                      <Paperclip className="size-3" />{d.file_name}
                    </button>
                  ))}
                  <label className="flex cursor-pointer items-center gap-1 text-xs text-muted-foreground hover:text-primary">
                    <Paperclip className="size-3" /> Anexar
                    <input type="file" multiple accept=".pdf,image/*" className="hidden" onChange={async (e) => { const l = Array.from(e.target.files ?? []); e.target.value = ""; if (l.length) { await attach(r.id, l); toast.success("Anexo guardado"); } }} />
                  </label>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-3 w-full sm:w-auto pt-2 sm:pt-0 border-t sm:border-t-0 border-border/40 shrink-0">
              <div className="text-left sm:text-right">
                <p className="font-semibold text-sm sm:text-base">{brl(r.cost)}</p>
                <button onClick={() => m.update.mutate({ id: r.id, paid: !r.paid })}>
                  <Badge variant={r.paid ? "default" : "outline"} className="cursor-pointer text-[10px]">{r.paid ? "Pago" : "A pagar"}</Badge>
                </button>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  aria-label="Visualizar e editar"
                  onClick={() => openEditRes(r)}
                  className="p-1.5 text-muted-foreground hover:text-primary"
                >
                  <Pencil className="size-4" />
                </button>
                <button aria-label="Remover" onClick={() => m.remove.mutate(r.id)} className="p-1.5 text-muted-foreground hover:text-destructive"><Trash2 className="size-4" /></button>
              </div>
            </div>
          </div>
        );
      })}
      <Dialog open={!!editingRes} onOpenChange={(v) => { if (!v) setEditingRes(null); }}>
        <DialogContent className="w-[calc(100vw-1.5rem)] sm:max-w-lg max-h-[88dvh] overflow-y-auto overflow-x-hidden p-4 sm:p-6">
          {editingRes && (() => {
            const ef = reservationFields(editResForm.kind);
            const attachedDocs = docs.filter((d) => d.reservation_id === editingRes.id);
            return (
              <>
                <DialogHeader>
                  <DialogTitle className="font-display text-xl">
                    {RESERVATION_KINDS[editingRes.kind] ?? "Reserva"} · Detalhes
                  </DialogTitle>
                </DialogHeader>
                <form onSubmit={saveEditRes} className="space-y-3 pt-1">
                  <div className="space-y-1">
                    <Label htmlFor="edit-res-title">{ef.title} *</Label>
                    <Input
                      id="edit-res-title"
                      required
                      value={editResForm.title}
                      onChange={(e) => setEditResForm((p) => ({ ...p, title: e.target.value }))}
                    />
                  </div>
                  {(ef.provider || ef.code) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {ef.provider && (
                        <div className="space-y-1">
                          <Label htmlFor="edit-res-provider">{ef.provider}</Label>
                          <Input
                            id="edit-res-provider"
                            value={editResForm.provider}
                            onChange={(e) => setEditResForm((p) => ({ ...p, provider: e.target.value }))}
                          />
                        </div>
                      )}
                      {ef.code && (
                        <div className="space-y-1">
                          <Label htmlFor="edit-res-code">{ef.code}</Label>
                          <Input
                            id="edit-res-code"
                            value={editResForm.confirmation_code}
                            onChange={(e) => setEditResForm((p) => ({ ...p, confirmation_code: e.target.value }))}
                          />
                        </div>
                      )}
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label htmlFor="edit-res-start">{ef.start}</Label>
                      <Input
                        id="edit-res-start"
                        type="datetime-local"
                        value={editResForm.starts_at}
                        onChange={(e) => setEditResForm((p) => ({ ...p, starts_at: e.target.value }))}
                      />
                    </div>
                    {ef.end && (
                      <div className="space-y-1">
                        <Label htmlFor="edit-res-end">{ef.end}</Label>
                        <Input
                          id="edit-res-end"
                          type="datetime-local"
                          value={editResForm.ends_at}
                          onChange={(e) => setEditResForm((p) => ({ ...p, ends_at: e.target.value }))}
                        />
                      </div>
                    )}
                  </div>
                  {ef.address && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label htmlFor="edit-res-addr">{ef.address}</Label>
                        <Input
                          id="edit-res-addr"
                          value={editResForm.address}
                          onChange={(e) => setEditResForm((p) => ({ ...p, address: e.target.value }))}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="edit-res-maps">Link Maps</Label>
                        <Input
                          id="edit-res-maps"
                          value={editResForm.maps_url}
                          onChange={(e) => setEditResForm((p) => ({ ...p, maps_url: e.target.value }))}
                        />
                      </div>
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                    <div className="space-y-1">
                      <Label htmlFor="edit-res-cost">Valor (R$)</Label>
                      <Input
                        id="edit-res-cost"
                        type="number"
                        step="0.01"
                        value={editResForm.cost}
                        onChange={(e) => setEditResForm((p) => ({ ...p, cost: e.target.value }))}
                      />
                    </div>
                    <div className="flex items-center justify-between rounded-xl border p-3 sm:mt-5">
                      <Label htmlFor="edit-res-paid" className="cursor-pointer">Pago</Label>
                      <Switch
                        id="edit-res-paid"
                        checked={editResForm.paid}
                        onCheckedChange={(v) => setEditResForm((p) => ({ ...p, paid: v }))}
                      />
                    </div>
                  </div>
                  {attachedDocs.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <Label className="text-xs text-muted-foreground">Anexos</Label>
                      <div className="flex flex-wrap gap-2">
                        {attachedDocs.map((d) => (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => openDoc(d)}
                            className="flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-xs hover:bg-muted"
                          >
                            <Paperclip className="size-3" />
                            {d.file_name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  <DialogFooter className="gap-2 pt-2">
                    <Button type="button" variant="ghost" onClick={() => setEditingRes(null)} disabled={editSaving}>
                      Cancelar
                    </Button>
                    <Button type="submit" className="rounded-full" disabled={editSaving}>
                      {editSaving ? "Salvando…" : "Salvar alterações"}
                    </Button>
                  </DialogFooter>
                </form>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>
      <DocumentPreviewModal doc={previewDoc} onClose={() => setPreviewDoc(null)} />
    </div>
  );
}

export function mapsHref(r: { address: string | null; maps_url: string | null }) {
  return r.maps_url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(r.address ?? "")}`;
}

export function ExpensesTab({ tripId, familyId, budget }: Props & { budget: number }) {
  const { data = [] } = useTripRows("expenses", tripId);
  const { data: res = [] } = useTripRows("reservations", tripId);
  const m = useTripMutations("expenses", tripId, familyId);
  const [f, setF] = useState({ description: "", category: "alimentacao", amount: "", paid_by: "" });
  const [editingExp, setEditingExp] = useState<(typeof data)[number] | null>(null);
  const [editExpForm, setEditExpForm] = useState({ description: "", category: "alimentacao", amount: "", paid_by: "" });

  function openEditExp(e: (typeof data)[number]) {
    setEditingExp(e);
    setEditExpForm({
      description: e.description || "",
      category: e.category || "alimentacao",
      amount: e.amount ? String(e.amount) : "",
      paid_by: e.paid_by || "",
    });
  }

  async function saveEditExp(ev: React.FormEvent) {
    ev.preventDefault();
    if (!editingExp) return;
    await m.update.mutateAsync({
      id: editingExp.id,
      description: editExpForm.description.trim(),
      category: editExpForm.category,
      amount: Number(editExpForm.amount || 0),
      paid_by: editExpForm.paid_by.trim() || null,
    });
    toast.success("Gasto atualizado!");
    setEditingExp(null);
  }

  const expenseTotal = data.reduce((s, e) => s + Number(e.amount), 0);
  const resTotal = res.reduce((s, r) => s + Number(r.cost), 0);
  const total = expenseTotal + resTotal;
  const byCat: Record<string, number> = { hospedagem: 0 };
  res.forEach((r) => {
    const c = r.kind === "hospedagem" ? "hospedagem" : r.kind === "seguro" ? "seguro" : r.kind === "restaurante" ? "alimentacao" : r.kind === "ingresso" ? "passeios" : "transporte";
    byCat[c] = (byCat[c] ?? 0) + Number(r.cost);
  });
  data.forEach((e) => (byCat[e.category] = (byCat[e.category] ?? 0) + Number(e.amount)));
  const pct = budget > 0 ? Math.min(100, (total / budget) * 100) : 0;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="space-y-4">
        <form
          className="grid gap-2 rounded-2xl border bg-card p-4 shadow-soft sm:grid-cols-[1fr_150px_110px_120px_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            m.add.mutate({ description: f.description, category: f.category, amount: Number(f.amount), paid_by: f.paid_by || null }, { onSuccess: () => setF({ ...f, description: "", amount: "" }) });
          }}
        >
          <Input required placeholder="Gasto (ex.: almoço)" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
          <Select value={f.category} onValueChange={(v) => setF({ ...f, category: v })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{Object.entries(EXPENSE_CATEGORIES).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
          </Select>
          <Input required type="number" min="0" step="0.01" placeholder="R$" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
          <Input placeholder="Quem pagou" value={f.paid_by} onChange={(e) => setF({ ...f, paid_by: e.target.value })} />
          <Button type="submit"><Plus /> Lançar</Button>
        </form>
        <div className="divide-y rounded-2xl border bg-card shadow-soft">
          {data.length === 0 && <p className="p-8 text-center text-muted-foreground">Lance os gastos do dia a dia. Reservas já entram no total automaticamente.</p>}
          {[...data].reverse().map((e) => (
            <div key={e.id} className="flex items-center gap-3 px-4 py-3">
              <div className="flex-1">
                <p className="font-medium">{e.description}</p>
                <p className="text-xs text-muted-foreground">{EXPENSE_CATEGORIES[e.category]} · {fmtDate(e.spent_on)}{e.paid_by ? ` · ${e.paid_by}` : ""}</p>
              </div>
              <span className="font-semibold">{brl(e.amount)}</span>
              <button type="button" aria-label="Editar gasto" onClick={() => openEditExp(e)} className="p-1 text-muted-foreground hover:text-primary"><Pencil className="size-4" /></button>
              <button aria-label="Remover" onClick={() => m.remove.mutate(e.id)}><Trash2 className="size-4 text-muted-foreground hover:text-destructive" /></button>
            </div>
          ))}
        </div>
        <Dialog open={!!editingExp} onOpenChange={(v) => { if (!v) setEditingExp(null); }}>
          <DialogContent className="w-[calc(100vw-1.5rem)] sm:max-w-md max-h-[88dvh] overflow-y-auto p-4 sm:p-6">
            <DialogHeader><DialogTitle className="font-display text-xl">Editar gasto</DialogTitle></DialogHeader>
            <form onSubmit={saveEditExp} className="space-y-3 pt-1">
              <div className="space-y-1">
                <Label htmlFor="edit-exp-desc">Descrição *</Label>
                <Input id="edit-exp-desc" required value={editExpForm.description} onChange={(e) => setEditExpForm((p) => ({ ...p, description: e.target.value }))} />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Categoria</Label>
                  <Select value={editExpForm.category} onValueChange={(v) => setEditExpForm((p) => ({ ...p, category: v }))}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{Object.entries(EXPENSE_CATEGORIES).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="edit-exp-amt">Valor (R$) *</Label>
                  <Input id="edit-exp-amt" required type="number" step="0.01" value={editExpForm.amount} onChange={(e) => setEditExpForm((p) => ({ ...p, amount: e.target.value }))} />
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-exp-paid">Quem pagou</Label>
                <Input id="edit-exp-paid" value={editExpForm.paid_by} onChange={(e) => setEditExpForm((p) => ({ ...p, paid_by: e.target.value }))} />
              </div>
              <DialogFooter className="gap-2 pt-2">
                <Button type="button" variant="ghost" onClick={() => setEditingExp(null)}>Cancelar</Button>
                <Button type="submit" className="rounded-full">Salvar</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>
      <aside className="space-y-4 rounded-2xl border bg-card p-5 shadow-soft">
        <div>
          <p className="text-sm text-muted-foreground">Total da viagem</p>
          <p className="font-display text-4xl font-semibold">{brl(total)}</p>
          {budget > 0 && (
            <>
              <Progress value={pct} className="mt-3" />
              <p className="mt-2 text-xs text-muted-foreground">
                {total <= budget ? `Sobram ${brl(budget - total)} do orçamento de ${brl(budget)}` : `${brl(total - budget)} acima do orçamento`}
              </p>
            </>
          )}
        </div>
        <ul className="space-y-2 text-sm">
          {Object.entries(byCat).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([k, v]) => (
            <li key={k} className="flex justify-between"><span>{EXPENSE_CATEGORIES[k] ?? k}</span><span className="font-medium">{brl(v)}</span></li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
