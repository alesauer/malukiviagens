import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  ArrowDown,
  ArrowUp,
  Bed,
  Bus,
  Car,
  Check,
  CheckSquare,
  Clock,
  Compass,
  FileText,
  MapPin,
  Paperclip,
  PhoneCall,
  Plane,
  Plus,
  Route,
  Shield,
  Sparkles,
  Ticket,
  Trash2,
  CalendarPlus,
  Calendar,
  ExternalLink,
  Pencil,
  Utensils,
  WalletCards,
  type LucideIcon,
} from "lucide-react";
import { mapsHref } from "@/components/trip/MoneyTabs";
import { useTripMutations, useTripRows } from "@/lib/trip-data";
import { RESERVATION_KINDS, brl, fmtLongDay, tripDays } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { HIDDEN_FROM_ITINERARY_TAG, itineraryReservations } from "@/lib/reservation-fields";
import { cleanActivityNotes, getActivityDocIds, getActivityMapsUrl, getActivityOrder, getActivitySiteUrl, sortDayActivities, withActivityDocIds, withActivityMapsUrl, withActivityOrder, withActivitySiteUrl } from "@/lib/itinerary-order";
import { SuggestItineraryModal } from "@/components/trip/SuggestItineraryModal";
import { AddTripItemDialog } from "@/components/trip/AddTripItemDialog";
import { AddressWithMapsFields } from "@/components/trip/AddressWithMapsFields";
import { ReservationDetailDialog, type ReservationRow } from "@/components/trip/ReservationDetailDialog";
import { DocumentPreviewModal, type PreviewDocument } from "@/components/trip/DocumentPreviewModal";
import { createDocumentPreviewUrls, uploadTripDocument } from "@/lib/documents";

type Props = {
  tripId: string;
  familyId?: string | undefined;
  start: string;
  end: string;
  tripTitle?: string | undefined;
  destination?: string | null | undefined;
  category?: string | null | undefined;
  readOnly?: boolean | undefined;
};

function getMatchingReservation(
  activity: { title: string; notes?: string | null },
  reservations: Array<{ id?: string; title: string; confirmation_code?: string | null; kind?: string }>
) {
  const refMatch = activity.notes?.match(/\[ref:([^\]]+)\]/);
  if (refMatch?.[1]) {
    const byId = reservations.find((r) => r.id === refMatch[1]);
    if (byId) return byId;
  }
  const clean = (s: string) =>
    s
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]/g, "");

  const aTitle = clean(activity.title);
  const aNotes = activity.notes ? clean(activity.notes) : "";

  return reservations.find((r) => {
    const rTitle = clean(r.title);
    if (!rTitle) return false;
    if (aTitle.includes(rTitle) || rTitle.includes(aTitle)) return true;
    if (r.confirmation_code && (aTitle.includes(clean(r.confirmation_code)) || aNotes.includes(clean(r.confirmation_code)))) {
      return true;
    }
    const words = aTitle.split(/\s+/).filter((w) => w.length > 4);
    return words.some((w) => rTitle.includes(w));
  });
}

const RESERVATION_ICONS: Record<string, LucideIcon> = {
  hospedagem: Bed,
  voo: Plane,
  onibus: Bus,
  carro: Car,
  restaurante: Utensils,
  ingresso: Ticket,
  seguro: Shield,
};

function getActivityTypeIcon(
  activity: { title: string; notes?: string | null },
  reservations: Array<{ title: string; confirmation_code?: string | null; kind?: string }>,
): LucideIcon {
  const matched = getMatchingReservation(activity, reservations);
  if (matched?.kind && RESERVATION_ICONS[matched.kind]) {
    return RESERVATION_ICONS[matched.kind]!;
  }
  if (activity.title.startsWith("Checklist:")) return CheckSquare;
  if (activity.title.startsWith("Documento:")) return FileText;
  if (activity.title.startsWith("Emergência:")) return PhoneCall;
  if (activity.notes?.startsWith("Gasto (")) return WalletCards;
  if (activity.location?.includes(" → ")) return Route;
  return Compass;
}

function activityLocationHref(location: string, notes?: string | null): string {
  const savedMapsUrl = getActivityMapsUrl(notes);
  if (savedMapsUrl) return savedMapsUrl;
  if (location.includes(" → ")) {
    const [origin, dest] = location.split(" → ");
    if (origin && dest) {
      return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin.trim())}&destination=${encodeURIComponent(dest.trim())}`;
    }
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`;
}

export function ItineraryTab({
  tripId,
  familyId,
  start,
  end,
  tripTitle = "",
  destination = "",
  category = "ferias",
  readOnly = false,
}: Props) {
  const { data = [] } = useTripRows("activities", tripId);
  const m = useTripMutations("activities", tripId, familyId);
  const qc = useQueryClient();
  const { data: res = [] } = useTripRows("reservations", tripId);
  const { data: docs = [] } = useTripRows("documents", tripId);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [dayAddTarget, setDayAddTarget] = useState<string | null>(null);
  const [selectedRes, setSelectedRes] = useState<ReservationRow | null>(null);
  const [previewDoc, setPreviewDoc] = useState<PreviewDocument | null>(null);
  const [actUploading, setActUploading] = useState(false);
  const [editingActivity, setEditingActivity] = useState<(typeof data)[0] | null>(null);
  const [editForm, setEditForm] = useState({
    title: "",
    date: "",
    time: "",
    location: "",
    maps_url: "",
    site_url: "",
    cost: "",
    notes: "",
  });

  async function openTimelineItem(activity: (typeof data)[0]) {
    const matchedRes = getMatchingReservation(activity, res);
    if (matchedRes) {
      setSelectedRes(matchedRes);
      return;
    }
    if (activity.title.startsWith("Documento: ")) {
      const fileName = activity.title.replace("Documento: ", "").trim();
      const matchedDoc = docs.find((d) => d.file_name === fileName || d.title === fileName);
      if (matchedDoc) {
        try {
          setPreviewDoc(await createDocumentPreviewUrls(matchedDoc));
          return;
        } catch (e) {
          toast.error(e instanceof Error ? e.message : "Falha ao abrir documento");
        }
      }
    }
    openEditModal(activity);
  }

  function openEditModal(activity: (typeof data)[0], defaultDay?: string) {
    setEditingActivity(activity);
    setEditForm({
      title: activity.title || "",
      date: activity.date || defaultDay || "__undated__",
      time: activity.time ? activity.time.slice(0, 5) : "",
      location: activity.location || "",
      maps_url: getActivityMapsUrl(activity.notes),
      site_url: getActivitySiteUrl(activity.notes),
      cost: activity.estimated_cost && Number(activity.estimated_cost) > 0 ? String(activity.estimated_cost) : "",
      notes: cleanActivityNotes(activity.notes),
    });
  }

  async function moveDayItem(dayItems: (typeof data)[number][], index: number, direction: -1 | 1) {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= dayItems.length) return;

    const reordered = [...dayItems];
    const [moved] = reordered.splice(index, 1);
    if (!moved) return;
    reordered.splice(targetIndex, 0, moved);

    const updatedNotesById = new Map<string, string>();
    reordered.forEach((item, idx) => {
      updatedNotesById.set(item.id, withActivityOrder(item.notes, idx));
    });

    qc.setQueryData(["activities", tripId], (old: typeof data | undefined) =>
      (old ?? []).map((row) =>
        updatedNotesById.has(row.id) ? { ...row, notes: updatedNotesById.get(row.id)! } : row,
      ),
    );

    try {
      await Promise.all(
        reordered.map(async (item) => {
          const nextNotes = updatedNotesById.get(item.id)!;
          if (nextNotes === (item.notes ?? "")) return;
          const { error } = await supabase.from("activities").update({ notes: nextNotes }).eq("id", item.id);
          if (error) throw error;
        }),
      );
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao reordenar atividades.");
      qc.invalidateQueries({ queryKey: ["activities", tripId] });
    }
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingActivity) return;
    if (!editForm.title.trim()) {
      toast.error("O título da atividade é obrigatório.");
      return;
    }

    const targetDate = editForm.date === "__undated__" || !editForm.date ? null : editForm.date;
    const existingOrder = getActivityOrder(editingActivity.notes);
    const existingDocIds = getActivityDocIds(editingActivity.notes);
    const cleanedNotes = editForm.notes.trim();
    const withOrder =
      existingOrder !== null
        ? withActivityOrder(cleanedNotes, existingOrder)
        : cleanedNotes || null;
    const withMap = withActivityMapsUrl(withOrder, editForm.maps_url);
    const withSite = withActivitySiteUrl(withMap, editForm.site_url);
    const finalNotes = existingDocIds.length > 0 ? withActivityDocIds(withSite, existingDocIds) : withSite;

    await m.update.mutateAsync({
      id: editingActivity.id,
      title: editForm.title.trim(),
      date: targetDate,
      time: editForm.time ? `${editForm.time}:00` : null,
      location: editForm.location.trim() || null,
      estimated_cost: editForm.cost ? Number(editForm.cost) : 0,
      notes: finalNotes,
    });

    if (targetDate) {
      const dayIdx = days.indexOf(targetDate);
      toast.success(
        dayIdx >= 0
          ? `Atividade salva no Dia ${dayIdx + 1}!`
          : "Atividade atualizada com sucesso!"
      );
    } else {
      toast.success("Atividade salva em Ideias sem data!");
    }

    setEditingActivity(null);
  }

  const days = tripDays(start, end);
  const timelineActivities = data.filter((a) => !a.notes?.includes(HIDDEN_FROM_ITINERARY_TAG));
  const localDay = (iso: string) => {
    const d = new Date(iso);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const localTime = (iso: string | null) =>
    iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "";
  const undated = timelineActivities.filter((a) => !a.date || !days.includes(a.date));

  return (
    <div className="space-y-6">
      {/* Barra Superior do Roteiro com Opção de Sugerir Roteiro */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/70 bg-card p-4 shadow-soft">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-foreground md:text-xl">
            Roteiro da Viagem
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            {days.length} {days.length === 1 ? "dia planejado" : "dias planejados"} · {timelineActivities.length}{" "}
            {timelineActivities.length === 1 ? "atividade na timeline" : "atividades na timeline"}
          </p>
        </div>

        {!readOnly && (
          <Button
            type="button"
            onClick={() => setSuggestOpen(true)}
            className="rounded-full font-semibold text-xs gap-1.5 shadow-soft"
          >
            <Sparkles className="size-3.5 text-accent" />
            Sugerir roteiro
          </Button>
        )}
      </div>

      <SuggestItineraryModal
        open={suggestOpen}
        onOpenChange={setSuggestOpen}
        tripId={tripId}
        tripTitle={tripTitle}
        destination={destination}
        category={category}
        start={start}
        end={end}
        existingActivities={data.map((a) => ({ id: a.id, title: a.title, date: a.date }))}
        onAddActivity={async (payload) => {
          await m.add.mutateAsync(payload);
        }}
      />
      {days.map((day, i) => {
        const items = sortDayActivities(timelineActivities.filter((a) => a.date === day));
        return (
          <section key={day} className="rounded-2xl border bg-card p-5 shadow-soft">
            <header className="mb-3 flex items-baseline gap-3">
              <span className="font-display text-2xl font-semibold text-primary">Dia {i + 1}</span>
              <span className="text-sm capitalize text-muted-foreground">{fmtLongDay(day)}</span>
            </header>
            <ul className="space-y-2">
              {itineraryReservations(res).filter((r) => r.starts_at && localDay(r.starts_at) === day).map((r) => {
                const ResIcon = RESERVATION_ICONS[r.kind] ?? Ticket;
                const resDocsCount = docs.filter((d) => d.reservation_id === r.id).length;
                return (
                <li key={r.id} className="flex items-start gap-3 rounded-xl bg-secondary/60 px-2 py-2">
                  <ResIcon className="mt-0.5 size-5 shrink-0 text-accent" />
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => setSelectedRes(r)}
                      className="text-left font-medium hover:text-primary transition-colors cursor-pointer"
                    >
                      {r.title} <span className="text-xs font-normal text-muted-foreground">· {RESERVATION_KINDS[r.kind] ?? "Reserva"}</span>
                    </button>
                    <p className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1"><Clock className="size-3" />{localTime(r.starts_at)}</span>
                      {(r.address || r.maps_url) && (
                        <a className="flex items-center gap-1 hover:text-primary" target="_blank" rel="noreferrer" href={mapsHref(r)}><MapPin className="size-3" />{r.address || "Mapa"}</a>
                      )}
                      {r.confirmation_code && <span>Cód. {r.confirmation_code}</span>}
                      {resDocsCount > 0 && (
                        <button type="button" onClick={() => setSelectedRes(r)} className="inline-flex items-center gap-1 text-primary hover:underline cursor-pointer">
                          <Paperclip className="size-3" />{resDocsCount} {resDocsCount === 1 ? "anexo" : "anexos"}
                        </button>
                      )}
                    </p>
                  </div>
                </li>
                );
              })}
              {items.map((a, idx) => {
                const TypeIcon = getActivityTypeIcon(a, res);
                const matchedRes = getMatchingReservation(a, res);
                const directDocsCount = getActivityDocIds(a.notes).length;
                const matchedDocsCount =
                  directDocsCount + (matchedRes ? docs.filter((d) => d.reservation_id === matchedRes.id).length : 0);
                const displayNotes = cleanActivityNotes(a.notes);
                const siteUrl = getActivitySiteUrl(a.notes);
                return (
                <li key={a.id} className="group flex items-start gap-3 rounded-xl px-2 py-2 hover:bg-muted">
                  <button
                    aria-label={a.done ? "Desmarcar" : "Marcar como feito"}
                    disabled={readOnly}
                    onClick={() => {
                      if (!readOnly) m.update.mutate({ id: a.id, done: !a.done });
                    }}
                    className={cn("mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border-2", a.done ? "border-success bg-success text-primary-foreground" : "border-input", readOnly && "cursor-default opacity-80")}
                  >
                    {a.done && <Check className="size-3" />}
                  </button>
                  <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-lg bg-secondary text-primary">
                    <TypeIcon className="size-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => void openTimelineItem(a)}
                      className={cn("text-left font-medium hover:text-primary transition-colors cursor-pointer", a.done && "text-muted-foreground line-through")}
                    >
                      {a.title}
                    </button>
                    {displayNotes && (
                      <p className="text-xs text-muted-foreground/85 line-clamp-2 mt-0.5 italic">
                        {displayNotes}
                      </p>
                    )}
                    <p className="flex flex-wrap gap-x-3 text-xs text-muted-foreground mt-0.5">
                      {a.time && <span className="flex items-center gap-1"><Clock className="size-3" />{a.time.slice(0, 5)}</span>}
                      {a.location && (
                        <a className="flex items-center gap-1 hover:text-primary" target="_blank" rel="noreferrer" href={activityLocationHref(a.location, a.notes)}>
                          <MapPin className="size-3" />{a.location}
                        </a>
                      )}
                      {siteUrl && (
                        <a className="flex items-center gap-1 text-primary hover:underline" target="_blank" rel="noreferrer" href={siteUrl}>
                          <ExternalLink className="size-3" />Site
                        </a>
                      )}
                      {Number(a.estimated_cost) > 0 && <span>{brl(a.estimated_cost)}</span>}
                      {matchedDocsCount > 0 && (
                        <button type="button" onClick={() => void openTimelineItem(a)} className="inline-flex items-center gap-1 text-primary hover:underline cursor-pointer">
                          <Paperclip className="size-3" />{matchedDocsCount} {matchedDocsCount === 1 ? "anexo" : "anexos"}
                        </button>
                      )}
                    </p>
                  </div>
                  {!readOnly && (
                  <div className="flex items-center gap-0.5 opacity-80 sm:opacity-0 transition group-hover:opacity-100 sm:group-focus-within:opacity-100 shrink-0">
                    {items.length > 1 && (
                      <>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          disabled={idx === 0}
                          aria-label="Mover para cima"
                          title="Mover para cima"
                          onClick={() => void moveDayItem(items, idx, -1)}
                          className="size-8 text-muted-foreground hover:text-primary hover:bg-primary/10 rounded-lg transition-colors disabled:opacity-30"
                        >
                          <ArrowUp className="size-4" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          disabled={idx === items.length - 1}
                          aria-label="Mover para baixo"
                          title="Mover para baixo"
                          onClick={() => void moveDayItem(items, idx, 1)}
                          className="size-8 text-muted-foreground hover:text-primary hover:bg-primary/10 rounded-lg transition-colors disabled:opacity-30"
                        >
                          <ArrowDown className="size-4" />
                        </Button>
                      </>
                    )}
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label="Visualizar e editar"
                      title="Visualizar e editar"
                      onClick={() => void openTimelineItem(a)}
                      className="size-8 text-muted-foreground hover:text-primary hover:bg-primary/10 rounded-lg transition-colors"
                    >
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label="Remover atividade"
                      title="Remover atividade"
                      onClick={() => m.remove.mutate(a.id)}
                      className="size-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg transition-colors"
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                  )}
                </li>
                );
              })}
            </ul>
            {!readOnly && (
              <button
                type="button"
                onClick={() => setDayAddTarget(day)}
                className="mt-2 flex items-center gap-1.5 px-2 text-sm font-medium text-primary hover:underline cursor-pointer"
              >
                <Plus className="size-4" /> Adicionar atividade
              </button>
            )}
          </section>
        );
      })}
      <section className="rounded-2xl border border-dashed border-border/80 bg-card/40 p-5 shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="text-lg font-semibold flex items-center gap-2">
              Ideias sem data
              {undated.length > 0 && (
                <Badge variant="secondary" className="rounded-full px-2 py-0.5 text-xs font-normal">
                  {undated.length}
                </Badge>
              )}
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground">
              Lugares e reservas que vocês querem conhecer, sem dia definido no roteiro.
            </p>
          </div>
        </div>

        {undated.length === 0 ? (
          <p className="text-xs text-muted-foreground italic py-2">
            Nenhuma ideia pendente no momento. Todas as atividades estão distribuídas nos dias da viagem!
          </p>
        ) : (
          <ul className="space-y-2.5">
            {undated.map((a) => {
              const matchingRes = getMatchingReservation(a, res);
              const isFromRes = !!matchingRes || (a.notes && /reserva|passaporte|voucher|ingresso/i.test(a.notes));
              const TypeIcon = getActivityTypeIcon(a, res);
              const cleanNotes = cleanActivityNotes(a.notes);
              const siteUrl = getActivitySiteUrl(a.notes);
              const directDocsCount = getActivityDocIds(a.notes).length;
              const matchedDocsCount =
                directDocsCount + (matchingRes ? docs.filter((d) => d.reservation_id === matchingRes.id).length : 0);

              return (
                <li
                  key={a.id}
                  className="group flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-border/70 bg-card p-3.5 shadow-soft hover:border-primary/40 hover:bg-muted/30 transition-all"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="flex size-6 shrink-0 items-center justify-center rounded-lg bg-secondary text-primary">
                        <TypeIcon className="size-3.5" />
                      </span>
                      <button
                        type="button"
                        onClick={() => void openTimelineItem(a)}
                        className="font-semibold text-sm text-foreground hover:text-primary transition-colors text-left cursor-pointer"
                      >
                        {a.title}
                      </button>
                      {isFromRes && (
                        <Badge
                          variant="secondary"
                          className="text-[10px] gap-1 px-2 py-0.5 font-medium bg-accent/15 text-accent border border-accent/30 rounded-full"
                        >
                          <Ticket className="size-2.5 shrink-0" />
                          Reserva vinculada
                        </Badge>
                      )}
                    </div>

                    {/* Descrição detalhada da ideia / reserva */}
                    {cleanNotes && (
                      <p className="text-xs text-muted-foreground/90 leading-relaxed">
                        {cleanNotes}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground pt-0.5">
                      {a.time && (
                        <span className="flex items-center gap-1">
                          <Clock className="size-3 shrink-0" />
                          <span>{a.time.slice(0, 5)}</span>
                        </span>
                      )}
                      {a.location && (
                        <a
                          className="flex items-center gap-1 hover:text-primary transition-colors"
                          target="_blank"
                          rel="noreferrer"
                          href={activityLocationHref(a.location, a.notes)}
                        >
                          <MapPin className="size-3 text-primary/70 shrink-0" />
                          <span>{a.location}</span>
                        </a>
                      )}
                      {siteUrl && (
                        <a
                          className="flex items-center gap-1 text-primary hover:underline transition-colors"
                          target="_blank"
                          rel="noreferrer"
                          href={siteUrl}
                        >
                          <ExternalLink className="size-3 shrink-0" />
                          <span>Site</span>
                        </a>
                      )}
                      {matchingRes?.confirmation_code && (
                        <span className="text-[11px] text-muted-foreground/80 font-mono">
                          Cód.: {matchingRes.confirmation_code}
                        </span>
                      )}
                      {Number(a.estimated_cost) > 0 && <span>{brl(a.estimated_cost)}</span>}
                      {matchedDocsCount > 0 && (
                        <button
                          type="button"
                          onClick={() => void openTimelineItem(a)}
                          className="inline-flex items-center gap-1 text-primary hover:underline cursor-pointer"
                        >
                          <Paperclip className="size-3" />
                          <span>
                            {matchedDocsCount} {matchedDocsCount === 1 ? "anexo" : "anexos"}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Ações: Adicionar ao roteiro, Editar e Excluir */}
                  {!readOnly && (
                  <div className="flex items-center gap-1.5 self-end sm:self-center shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-border/40 w-full sm:w-auto justify-end">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-8 px-2.5 text-xs font-semibold text-primary hover:text-primary hover:bg-primary/10 border-primary/30 gap-1.5 rounded-lg shadow-none"
                      title="Adicionar ideia ao roteiro"
                      aria-label="Adicionar ideia ao roteiro"
                      onClick={() => openEditModal(a, days[0] || "")}
                    >
                      <CalendarPlus className="size-3.5 text-primary" />
                      <span>Adicionar ao dia</span>
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="size-8 text-muted-foreground hover:text-primary hover:bg-primary/10 rounded-lg transition-colors"
                      aria-label="Editar ideia"
                      title="Editar ideia"
                      onClick={() => openEditModal(a)}
                    >
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="size-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg transition-colors"
                      aria-label="Remover ideia"
                      title="Remover ideia"
                      onClick={() => m.remove.mutate(a.id)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {!readOnly && (
        <div className="mt-3">
          <button
            type="button"
            onClick={() => setDayAddTarget("__undated__")}
            className="flex items-center gap-1.5 px-2 text-sm font-medium text-primary hover:underline cursor-pointer"
          >
            <Plus className="size-4" /> Adicionar atividade
          </button>
        </div>
        )}
      </section>

      {/* Modal para editar atividade ou ideia */}
      <Dialog open={!!editingActivity} onOpenChange={(open) => !open && setEditingActivity(null)}>
        <DialogContent className="w-[calc(100vw-1.5rem)] sm:max-w-lg max-h-[88dvh] overflow-y-auto p-5 sm:p-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg sm:text-xl font-display">
              <Pencil className="size-5 text-primary" />
              {editingActivity?.date ? "Editar Atividade" : "Editar Ideia / Agendar no Roteiro"}
            </DialogTitle>
            <DialogDescription className="text-xs sm:text-sm text-muted-foreground">
              Personalize o título, dia, horário, localização, notas e custos desta atividade.
            </DialogDescription>
          </DialogHeader>

          {editingActivity && (
            <form onSubmit={handleSaveEdit} className="space-y-4 pt-2">
              <div className="space-y-1.5">
                <Label htmlFor="edit-title">Título da Atividade *</Label>
                <Input
                  id="edit-title"
                  required
                  placeholder="Ex.: Visita ao Parque, Almoço..."
                  value={editForm.title}
                  onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="edit-day">Dia da Viagem</Label>
                  <Select
                    value={editForm.date}
                    onValueChange={(v) => setEditForm({ ...editForm, date: v })}
                  >
                    <SelectTrigger id="edit-day">
                      <SelectValue placeholder="Selecione o dia" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__undated__">
                        Sem data definida (Ideias sem data)
                      </SelectItem>
                      {days.map((day, idx) => (
                        <SelectItem key={day} value={day}>
                          Dia {idx + 1} · {fmtLongDay(day)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="edit-time">Horário</Label>
                    {editForm.time && (
                      <button
                        type="button"
                        onClick={() => setEditForm({ ...editForm, time: "" })}
                        className="text-[11px] text-muted-foreground hover:text-destructive underline"
                      >
                        Limpar
                      </button>
                    )}
                  </div>
                  <Input
                    id="edit-time"
                    type="time"
                    value={editForm.time}
                    onChange={(e) => setEditForm({ ...editForm, time: e.target.value })}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-[11px] text-muted-foreground mr-1">Sugestões de horário:</span>
                {["09:00", "10:30", "14:00", "16:00", "19:30"].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setEditForm({ ...editForm, time: preset })}
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 text-xs transition-colors",
                      editForm.time === preset
                        ? "border-primary bg-primary text-primary-foreground font-medium"
                        : "border-border hover:bg-muted text-muted-foreground"
                    )}
                  >
                    {preset}
                  </button>
                ))}
              </div>

              <AddressWithMapsFields
                addressLabel="Localização / Onde?"
                address={editForm.location}
                mapsUrl={editForm.maps_url}
                onAddressChange={(v) => setEditForm({ ...editForm, location: v })}
                onMapsUrlChange={(v) => setEditForm({ ...editForm, maps_url: v })}
                destinationHint={destination}
                addressId="edit-location"
                mapsId="edit-maps-url"
              />

              <div className="space-y-1.5">
                <Label htmlFor="edit-cost">Custo Estimado (R$)</Label>
                <Input
                  id="edit-cost"
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="0,00"
                  value={editForm.cost}
                  onChange={(e) => setEditForm({ ...editForm, cost: e.target.value })}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="edit-site">Link da página / site (opcional)</Label>
                <Input
                  id="edit-site"
                  type="url"
                  placeholder="https://..."
                  value={editForm.site_url}
                  onChange={(e) => setEditForm({ ...editForm, site_url: e.target.value })}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="edit-notes">Observações / Notas</Label>
                <Textarea
                  id="edit-notes"
                  rows={3}
                  placeholder="Dicas, códigos de ingressos, regras ou lembretes sobre esta atividade..."
                  value={editForm.notes}
                  onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                />
              </div>

              {(() => {
                const linkedDocIds = getActivityDocIds(editingActivity.notes);
                const linkedDocs = docs.filter((d) => linkedDocIds.includes(d.id));
                return (
                  <div className="space-y-2 rounded-xl border border-border/70 bg-secondary/30 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <Label className="text-xs font-medium">Arquivos anexados ({linkedDocs.length})</Label>
                      {familyId && (
                        <label className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-card border px-2.5 py-1 text-xs font-medium hover:border-primary/50">
                          <Paperclip className="size-3" />
                          {actUploading ? "Enviando…" : "Anexar arquivo"}
                          <input
                            type="file"
                            multiple
                            accept=".pdf,image/*"
                            disabled={actUploading}
                            className="hidden"
                            onChange={async (e) => {
                              const files = Array.from(e.target.files ?? []);
                              e.target.value = "";
                              if (!files.length || !familyId) return;
                              setActUploading(true);
                              try {
                                const newIds: string[] = [];
                                for (const file of files) {
                                  if (file.size > 25 * 1024 * 1024) {
                                    toast.error(`${file.name}: maior que 25 MB`);
                                    continue;
                                  }
                                  newIds.push(await uploadTripDocument({ familyId, tripId, file, kind: "voucher" }));
                                }
                                if (newIds.length > 0) {
                                  const nextNotes = withActivityDocIds(editingActivity.notes, newIds);
                                  await m.update.mutateAsync({ id: editingActivity.id, notes: nextNotes });
                                  setEditingActivity({ ...editingActivity, notes: nextNotes });
                                  qc.invalidateQueries({ queryKey: ["documents", tripId] });
                                  toast.success("Documento anexado à atividade!");
                                }
                              } catch (err) {
                                toast.error(err instanceof Error ? err.message : "Falha ao anexar arquivo");
                              } finally {
                                setActUploading(false);
                              }
                            }}
                          />
                        </label>
                      )}
                    </div>
                    {linkedDocs.length === 0 ? (
                      <p className="text-xs text-muted-foreground">Nenhum documento anexado.</p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {linkedDocs.map((d) => (
                          <button
                            key={d.id}
                            type="button"
                            onClick={async () => {
                              try {
                                setPreviewDoc(await createDocumentPreviewUrls(d));
                              } catch (err) {
                                toast.error(err instanceof Error ? err.message : "Falha ao abrir arquivo");
                              }
                            }}
                            className="flex items-center gap-1.5 rounded-full bg-card border px-2.5 py-1 text-xs hover:border-primary/50 hover:text-primary transition-colors cursor-pointer"
                          >
                            <Paperclip className="size-3 shrink-0" />
                            <span className="truncate max-w-[200px]">{d.file_name}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              <DialogFooter className="flex sm:justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setEditingActivity(null)}
                >
                  Cancelar
                </Button>
                <Button type="submit" className="gap-1.5">
                  <Check className="size-4" />
                  Salvar alterações
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <AddTripItemDialog
        open={dayAddTarget !== null}
        onOpenChange={(v) => { if (!v) setDayAddTarget(null); }}
        tripId={tripId}
        familyId={familyId}
        tripStart={start}
        tripEnd={end}
        destination={destination}
        allowedOptions={["atividade", "hospedagem", "voo", "restaurante"]}
        defaultDate={dayAddTarget ?? undefined}
      />
      <ReservationDetailDialog
        reservation={selectedRes}
        onClose={() => setSelectedRes(null)}
        tripId={tripId}
        familyId={familyId}
      />
      <DocumentPreviewModal doc={previewDoc} onClose={() => setPreviewDoc(null)} />
    </div>
  );
}
