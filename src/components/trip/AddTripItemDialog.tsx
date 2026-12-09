import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowLeft,
  Bed,
  Bus,
  Car,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Compass,
  FileText,
  Loader2,
  PhoneCall,
  Plane,
  Route,
  Shield,
  Sparkles,
  Ticket,
  Upload,
  Utensils,
  WalletCards,
  type LucideIcon,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { extractReservationFromDocument } from "@/lib/ai.functions";
import { prepareDocumentForOcr } from "@/lib/document-ocr";
import { withActivityDocIds, withActivityMapsUrl, withActivitySiteUrl } from "@/lib/itinerary-order";
import { geocodeToGoogleMapsUrl } from "@/lib/maps-geocode";
import { AddressWithMapsFields } from "@/components/trip/AddressWithMapsFields";
import { CHECKLIST_CATEGORIES } from "@/lib/checklist-template";
import { uploadTripDocument } from "@/lib/documents";
import { notifyTripUpdated } from "@/lib/trip-notify";
import { DOC_KINDS, EXPENSE_CATEGORIES, fmtLongDay, tripDays } from "@/lib/format";
import {
  HIDDEN_FROM_ITINERARY_TAG,
  applicableReservationValues,
  buildTimelineActivitiesForReservation,
  reservationFields,
  type ReservationKind,
} from "@/lib/reservation-fields";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

export type AddItemOptionId =
  | "atividade"
  | "hospedagem"
  | "voo"
  | "onibus"
  | "carro"
  | "restaurante"
  | "ingresso"
  | "seguro"
  | "gasto"
  | "checklist"
  | "documento"
  | "emergencia";

type OptionMeta = {
  id: AddItemOptionId;
  shortLabel: string;
  icon: LucideIcon;
  defaultTimeline: boolean;
  reservationKind?: ReservationKind;
};

export const ADD_ITEM_OPTIONS: readonly OptionMeta[] = [
  { id: "atividade", shortLabel: "Passeio", icon: Compass, defaultTimeline: true },
  { id: "hospedagem", shortLabel: "Hospedagem", icon: Bed, defaultTimeline: false, reservationKind: "hospedagem" },
  { id: "voo", shortLabel: "Voo", icon: Plane, defaultTimeline: true, reservationKind: "voo" },
  { id: "onibus", shortLabel: "Ônibus / Trem", icon: Bus, defaultTimeline: true, reservationKind: "onibus" },
  { id: "carro", shortLabel: "Carro", icon: Car, defaultTimeline: false, reservationKind: "carro" },
  { id: "restaurante", shortLabel: "Restaurante", icon: Utensils, defaultTimeline: true, reservationKind: "restaurante" },
  { id: "ingresso", shortLabel: "Ingresso", icon: Ticket, defaultTimeline: true, reservationKind: "ingresso" },
  { id: "gasto", shortLabel: "Gasto", icon: WalletCards, defaultTimeline: false },
  { id: "checklist", shortLabel: "Checklist", icon: CheckSquare, defaultTimeline: false },
  { id: "documento", shortLabel: "Documento", icon: FileText, defaultTimeline: false },
  { id: "seguro", shortLabel: "Seguro", icon: Shield, defaultTimeline: false, reservationKind: "seguro" },
  { id: "emergencia", shortLabel: "Emergência", icon: PhoneCall, defaultTimeline: false },
];

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tripId: string;
  familyId?: string | undefined;
  tripStart: string;
  tripEnd: string;
  destination?: string | null | undefined;
  allowedOptions?: readonly AddItemOptionId[] | undefined;
  defaultDate?: string | undefined;
};

export function AddTripItemDialog({
  open,
  onOpenChange,
  tripId,
  familyId,
  tripStart,
  tripEnd,
  destination,
  allowedOptions,
  defaultDate,
}: Props) {
  const qc = useQueryClient();
  const extractReservationFn = useServerFn(extractReservationFromDocument);
  const days = tripDays(tripStart, tripEnd);

  const [step, setStep] = useState<"pick" | "form">("pick");
  const [selectedId, setSelectedId] = useState<AddItemOptionId>("atividade");
  const [showMoreDetails, setShowMoreDetails] = useState(false);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrStatus, setOcrStatus] = useState<string>("Lendo…");
  const [ocrFilledFile, setOcrFilledFile] = useState<string | null>(null);
  const [addToTimeline, setAddToTimeline] = useState(true);
  const [timelineDay, setTimelineDay] = useState<string>(days[0] ?? "__undated__");
  const [saving, setSaving] = useState(false);

  // Atividade
  const [activityMode, setActivityMode] = useState<"normal" | "rota">("normal");
  const [actForm, setActForm] = useState({ title: "", origin: "", destination: "", date: days[0] ?? "__undated__", time: "", location: "", maps_url: "", site_url: "", cost: "", notes: "" });
  const [actFiles, setActFiles] = useState<File[]>([]);

  // Reserva
  const [resForm, setResForm] = useState({ title: "", provider: "", confirmation_code: "", starts_at: "", ends_at: "", cost: "", address: "", maps_url: "", site_url: "", notes: "" });
  const [resFiles, setResFiles] = useState<File[]>([]);
  const [resTimelineDay, setResTimelineDay] = useState<string>("__from_start__");

  // Gasto
  const [expForm, setExpForm] = useState({ description: "", category: "alimentacao", amount: "", paid_by: "" });

  // Checklist
  const [chkForm, setChkForm] = useState({ kind: CHECKLIST_CATEGORIES[0]?.id ?? "antes_viagem", title: "", owner_name: "" });

  // Documento
  const [docForm, setDocForm] = useState<{ kind: string; file: File | null }>({ kind: "voucher", file: null });

  // Emergência
  const [emgForm, setEmgForm] = useState({ name: "", phone: "", notes: "" });

  const visibleOptions = allowedOptions?.length
    ? ADD_ITEM_OPTIONS.filter((o) => allowedOptions.includes(o.id))
    : ADD_ITEM_OPTIONS;
  const currentOption = ADD_ITEM_OPTIONS.find((o) => o.id === selectedId) ?? ADD_ITEM_OPTIONS[0]!;
  const CurrentIcon = currentOption.icon;
  const resFields = currentOption.reservationKind ? reservationFields(currentOption.reservationKind) : null;

  function resetFormState(nextId: AddItemOptionId = "atividade") {
    const opt = ADD_ITEM_OPTIONS.find((o) => o.id === nextId) ?? ADD_ITEM_OPTIONS[0]!;
    const targetDay =
      defaultDate === "__undated__"
        ? "__undated__"
        : defaultDate && days.includes(defaultDate)
          ? defaultDate
          : (days[0] ?? "__undated__");
    setSelectedId(nextId);
    setShowMoreDetails(false);
    setOcrLoading(false);
    setOcrFilledFile(null);
    setAddToTimeline(defaultDate ? true : opt.defaultTimeline);
    setTimelineDay(targetDay);
    setActivityMode("normal");
    setActForm({ title: "", origin: "", destination: "", date: targetDay, time: "", location: "", maps_url: "", site_url: "", cost: "", notes: "" });
    setActFiles([]);
    setResForm({
      title: "",
      provider: "",
      confirmation_code: "",
      starts_at: defaultDate && defaultDate !== "__undated__" ? `${defaultDate}T09:00` : "",
      ends_at: "",
      cost: "",
      address: "",
      maps_url: "",
      site_url: "",
      notes: "",
    });
    setResFiles([]);
    setResTimelineDay(defaultDate ?? "__from_start__");
    setExpForm({ description: "", category: "alimentacao", amount: "", paid_by: "" });
    setChkForm({ kind: CHECKLIST_CATEGORIES[0]?.id ?? "antes_viagem", title: "", owner_name: "" });
    setDocForm({ kind: "voucher", file: null });
    setEmgForm({ name: "", phone: "", notes: "" });
  }

  function handlePickOption(id: AddItemOptionId) {
    resetFormState(id);
    setStep("form");
  }

  function handleOpenChange(next: boolean) {
    if (next) {
      setStep("pick");
      resetFormState("atividade");
    }
    onOpenChange(next);
  }

  useEffect(() => {
    if (open) {
      setStep("pick");
      resetFormState("atividade");
    }
  }, [open, defaultDate]);

  async function handleDocumentOcrUpload(file: File | null, kind: AddItemOptionId) {
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      toast.error("Arquivo maior que 25 MB.");
      return;
    }

    setOcrLoading(true);
    setOcrStatus("Lendo arquivo…");
    setOcrFilledFile(null);
    try {
      const payload = await prepareDocumentForOcr(file, (msg) => setOcrStatus(msg));
      setOcrStatus("Extraindo dados com IA…");
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};

      const res = await extractReservationFn({
        data: {
          kind,
          ...payload,
          tripYear: tripStart.slice(0, 4),
        },
        headers,
      });

      if (!res.ok) {
        toast.error(res.message);
        return;
      }

      const d = res.data;

      if (kind === "atividade") {
        const isRoute = Boolean(d.origin && d.destination);
        if (isRoute) setActivityMode("rota");
        let autoMapsUrl = "";
        if (!isRoute && d.location) {
          const geo = await geocodeToGoogleMapsUrl(d.location, destination);
          autoMapsUrl = geo.url;
        }
        setActForm((prev) => ({
          ...prev,
          title: d.title || prev.title,
          origin: d.origin || prev.origin,
          destination: d.destination || prev.destination,
          date: d.date && days.includes(d.date) ? d.date : prev.date,
          time: d.time || prev.time,
          location: d.location || prev.location,
          maps_url: autoMapsUrl || prev.maps_url,
          cost: d.cost || prev.cost,
          notes: d.notes || prev.notes,
        }));
        setActFiles((prev) => (prev.some((p) => p.name === file.name && p.size === file.size) ? prev : [...prev, file]));
        if (d.location || d.cost || d.notes) setShowMoreDetails(true);
      } else if (currentOption.reservationKind) {
        let autoMapsUrl = "";
        if (d.address) {
          const geo = await geocodeToGoogleMapsUrl(d.address, destination);
          autoMapsUrl = geo.url;
        }
        setResForm((prev) => ({
          ...prev,
          title: d.title || prev.title,
          provider: d.provider || prev.provider,
          confirmation_code: d.confirmation_code || prev.confirmation_code,
          starts_at: d.starts_at || prev.starts_at,
          ends_at: d.ends_at || prev.ends_at,
          address: d.address || prev.address,
          maps_url: autoMapsUrl || prev.maps_url,
          cost: d.cost || prev.cost,
        }));
        setResFiles((prev) => (prev.some((p) => p.name === file.name && p.size === file.size) ? prev : [...prev, file]));
        if (d.provider || d.confirmation_code || d.address || d.cost) {
          setShowMoreDetails(true);
        }
      } else if (kind === "gasto") {
        const validCat = d.category && d.category in EXPENSE_CATEGORIES ? d.category : "";
        setExpForm((prev) => ({
          ...prev,
          description: d.description || d.title || prev.description,
          category: validCat || prev.category,
          amount: d.amount || d.cost || prev.amount,
          paid_by: d.paid_by || prev.paid_by,
        }));
        if (d.paid_by) setShowMoreDetails(true);
      } else if (kind === "checklist") {
        const validCat = CHECKLIST_CATEGORIES.some((c) => c.id === d.category) ? d.category : "";
        setChkForm((prev) => ({
          ...prev,
          title: d.title || prev.title,
          kind: validCat || prev.kind,
          owner_name: d.owner_name || prev.owner_name,
        }));
        if (d.owner_name) setShowMoreDetails(true);
      } else if (kind === "documento") {
        const validDocKind = d.doc_kind && d.doc_kind in DOC_KINDS ? d.doc_kind : "";
        setDocForm((prev) => ({
          kind: validDocKind || prev.kind,
          file,
        }));
      } else if (kind === "emergencia") {
        setEmgForm((prev) => ({
          ...prev,
          name: d.name || d.title || prev.name,
          phone: d.phone || prev.phone,
          notes: d.notes || prev.notes,
        }));
        if (d.notes) setShowMoreDetails(true);
      }

      setOcrFilledFile(file.name);
      toast.success("Dados extraídos! Confira os campos antes de salvar.");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Falha ao ler documento.");
    } finally {
      setOcrLoading(false);
    }
  }

  async function addTimelineReminder(title: string, notes?: string | null, estimatedCost = 0) {
    if (!familyId) return;
    const targetDate = timelineDay === "__undated__" || !timelineDay ? null : timelineDay;
    const { error } = await supabase.from("activities").insert({
      trip_id: tripId,
      family_id: familyId,
      title,
      date: targetDate,
      estimated_cost: estimatedCost,
      notes: notes || null,
    });
    if (error) throw error;
    qc.invalidateQueries({ queryKey: ["activities", tripId] });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!familyId) {
      toast.error("Família não identificada.");
      return;
    }

    setSaving(true);
    try {
      if (selectedId === "atividade") {
        const isRoute = activityMode === "rota";
        const origin = actForm.origin.trim();
        const dest = actForm.destination.trim();
        if (isRoute && (!origin || !dest)) {
          toast.error("Informe a origem e o destino da rota.");
          setSaving(false);
          return;
        }
        const finalTitle = actForm.title.trim() || (isRoute ? `${origin} → ${dest}` : "");
        if (!finalTitle) {
          toast.error(isRoute ? "Informe o nome da rota." : "Informe o título do passeio.");
          setSaving(false);
          return;
        }
        const targetDate = addToTimeline && actForm.date !== "__undated__" ? actForm.date : null;
        const rawNotes = actForm.notes.trim();
        const baseNotes = rawNotes || null;
        let notes =
          !isRoute && actForm.maps_url.trim()
            ? withActivityMapsUrl(baseNotes, actForm.maps_url)
            : baseNotes;
        if (actForm.site_url.trim()) {
          notes = withActivitySiteUrl(notes, actForm.site_url);
        }
        const finalLocation = isRoute ? `${origin} → ${dest}` : actForm.location.trim() || null;

        if (actFiles.length > 0) {
          const uploadedIds: string[] = [];
          for (const file of actFiles) {
            if (file.size > 25 * 1024 * 1024) {
              toast.error(`${file.name}: maior que 25 MB`);
              continue;
            }
            const docId = await uploadTripDocument({ familyId, tripId, file, kind: "voucher" });
            uploadedIds.push(docId);
          }
          if (uploadedIds.length > 0) {
            notes = withActivityDocIds(notes, uploadedIds);
            await qc.invalidateQueries({ queryKey: ["documents", tripId] });
          }
        }

        const { error } = await supabase.from("activities").insert({
          trip_id: tripId,
          family_id: familyId,
          title: finalTitle,
          date: targetDate,
          time: addToTimeline && actForm.time ? `${actForm.time}:00` : null,
          location: finalLocation,
          estimated_cost: actForm.cost ? Number(actForm.cost) : 0,
          notes,
        });
        if (error) throw error;
        await qc.invalidateQueries({ queryKey: ["activities", tripId] });
        void notifyTripUpdated(tripId, `Nova atividade: ${finalTitle}`);
        toast.success(
          targetDate
            ? isRoute
              ? "Rota adicionada à timeline!"
              : "Passeio adicionado à timeline!"
            : "Salvo em Ideias sem data!",
        );
      } else if (currentOption.reservationKind) {
        if (!resForm.title.trim()) {
          toast.error("Informe o título da reserva.");
          setSaving(false);
          return;
        }
        const kind = currentOption.reservationKind;
        const fields = reservationFields(kind);
        const values = applicableReservationValues(kind, resForm);

        const resNotesWithSite = withActivitySiteUrl(resForm.notes.trim(), resForm.site_url);
        const storedResNotes = [HIDDEN_FROM_ITINERARY_TAG, resNotesWithSite].filter(Boolean).join(" ");

        const { data: row, error } = await supabase
          .from("reservations")
          .insert({
            trip_id: tripId,
            family_id: familyId,
            kind,
            title: resForm.title.trim(),
            provider: values.provider.trim() || null,
            confirmation_code: values.confirmation_code.trim() || null,
            starts_at: resForm.starts_at ? new Date(resForm.starts_at).toISOString() : null,
            ends_at: values.ends_at ? new Date(values.ends_at).toISOString() : null,
            cost: Number(resForm.cost || 0),
            address: values.address.trim() || null,
            maps_url: values.maps_url.trim() || null,
            notes: storedResNotes,
          })
          .select("id")
          .single();
        if (error) throw error;

        if (resFiles.length > 0) {
          const docKind = kind === "seguro" ? "seguro" : "voucher";
          for (const file of resFiles) {
            if (file.size > 25 * 1024 * 1024) {
              toast.error(`${file.name}: maior que 25 MB`);
              continue;
            }
            await uploadTripDocument({ familyId, tripId, file, kind: docKind, reservationId: row.id });
          }
          qc.invalidateQueries({ queryKey: ["documents", tripId] });
        }

        if (addToTimeline) {
          const entries = buildTimelineActivitiesForReservation({
            kind,
            title: resForm.title,
            starts_at: resForm.starts_at,
            ends_at: values.ends_at,
            provider: values.provider,
            confirmation_code: values.confirmation_code,
            address: values.address,
            cost: Number(resForm.cost || 0),
            itineraryDay: resTimelineDay,
          });
          const { error: actErr } = await supabase.from("activities").insert(
            entries.map((entry) => {
              const baseEntryNotes = [entry.notes, resForm.notes.trim(), `[ref:${row.id}]`].filter(Boolean).join(" ");
              let entryNotes: string | null = baseEntryNotes || null;
              if (values.maps_url.trim()) {
                entryNotes = withActivityMapsUrl(entryNotes, values.maps_url);
              }
              if (resForm.site_url.trim()) {
                entryNotes = withActivitySiteUrl(entryNotes, resForm.site_url);
              }
              return {
                trip_id: tripId,
                family_id: familyId,
                ...entry,
                notes: entryNotes,
              };
            }),
          );
          if (actErr) throw actErr;
          await qc.invalidateQueries({ queryKey: ["activities", tripId] });
        }

        await qc.invalidateQueries({ queryKey: ["reservations", tripId] });
        void notifyTripUpdated(tripId, `Nova reserva: ${resForm.title.trim()}`);
        toast.success(addToTimeline ? "Reserva salva e adicionada à timeline!" : "Reserva salva!");
      } else if (selectedId === "gasto") {
        if (!expForm.description.trim() || !expForm.amount) {
          toast.error("Informe a descrição e o valor.");
          setSaving(false);
          return;
        }
        const amount = Number(expForm.amount);
        const { error } = await supabase.from("expenses").insert({
          trip_id: tripId,
          family_id: familyId,
          description: expForm.description.trim(),
          category: expForm.category,
          amount,
          paid_by: expForm.paid_by.trim() || null,
        });
        if (error) throw error;
        qc.invalidateQueries({ queryKey: ["expenses", tripId] });

        if (addToTimeline) {
          const catLabel = EXPENSE_CATEGORIES[expForm.category] ?? expForm.category;
          await addTimelineReminder(
            expForm.description.trim(),
            `Gasto (${catLabel})${expForm.paid_by.trim() ? ` · Pago por ${expForm.paid_by.trim()}` : ""}`,
            amount,
          );
        }
        void notifyTripUpdated(tripId, `Novo gasto: ${expForm.description.trim()}`);
        toast.success(addToTimeline ? "Gasto salvo e adicionado à timeline!" : "Gasto registrado!");
      } else if (selectedId === "checklist") {
        if (!chkForm.title.trim()) {
          toast.error("Informe o item do checklist.");
          setSaving(false);
          return;
        }
        const { error } = await supabase.from("checklist_items").insert({
          trip_id: tripId,
          family_id: familyId,
          kind: chkForm.kind,
          title: chkForm.title.trim(),
          owner_name: chkForm.owner_name.trim() || null,
        });
        if (error) throw error;
        qc.invalidateQueries({ queryKey: ["checklist_items", tripId] });

        if (addToTimeline) {
          await addTimelineReminder(
            `Checklist: ${chkForm.title.trim()}`,
            chkForm.owner_name.trim() ? `Responsável: ${chkForm.owner_name.trim()}` : null,
          );
        }
        void notifyTripUpdated(tripId, `Novo item no checklist: ${chkForm.title.trim()}`);
        toast.success(addToTimeline ? "Item salvo no checklist e na timeline!" : "Item adicionado ao checklist!");
      } else if (selectedId === "documento") {
        if (!docForm.file) {
          toast.error("Selecione um arquivo.");
          setSaving(false);
          return;
        }
        if (docForm.file.size > 25 * 1024 * 1024) {
          toast.error("Arquivo maior que 25 MB.");
          setSaving(false);
          return;
        }
        await uploadTripDocument({ familyId, tripId, file: docForm.file, kind: docForm.kind });
        qc.invalidateQueries({ queryKey: ["documents", tripId] });

        if (addToTimeline) {
          const docLabel = DOC_KINDS[docForm.kind] ?? docForm.kind;
          await addTimelineReminder(`Documento: ${docForm.file.name}`, `Tipo: ${docLabel}`);
        }
        void notifyTripUpdated(tripId, `Novo documento: ${docForm.file.name}`);
        toast.success(addToTimeline ? "Documento guardado e adicionado à timeline!" : "Documento guardado!");
      } else if (selectedId === "emergencia") {
        if (!emgForm.name.trim() || !emgForm.phone.trim()) {
          toast.error("Informe nome e telefone.");
          setSaving(false);
          return;
        }
        const { error } = await supabase.from("emergency_contacts").insert({
          trip_id: tripId,
          family_id: familyId,
          name: emgForm.name.trim(),
          phone: emgForm.phone.trim(),
          notes: emgForm.notes.trim() || null,
        });
        if (error) throw error;
        qc.invalidateQueries({ queryKey: ["emergency_contacts", tripId] });

        if (addToTimeline) {
          await addTimelineReminder(
            `Emergência: ${emgForm.name.trim()}`,
            `Tel: ${emgForm.phone.trim()}${emgForm.notes.trim() ? ` · ${emgForm.notes.trim()}` : ""}`,
          );
        }
        void notifyTripUpdated(tripId, `Novo contato de emergência: ${emgForm.name.trim()}`);
        toast.success(addToTimeline ? "Contato salvo e adicionado à timeline!" : "Contato adicionado!");
      }

      onOpenChange(false);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Não foi possível salvar.");
    } finally {
      setSaving(false);
    }
  }

  const hasMoreDetails = selectedId !== "documento";

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="w-[calc(100vw-1.5rem)] sm:max-w-md max-h-[88dvh] overflow-y-auto overflow-x-hidden p-5 sm:p-6">
        {step === "pick" ? (
          <>
            <DialogHeader>
              <DialogTitle className="font-display text-xl">O que deseja adicionar?</DialogTitle>
            </DialogHeader>
            <div className={`grid gap-2.5 pt-1 ${visibleOptions.length <= 4 ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3"}`}>
              {visibleOptions.map((opt) => {
                const Icon = opt.icon;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handlePickOption(opt.id)}
                    className="group flex flex-col items-center justify-center gap-2 rounded-2xl border border-border/70 bg-card p-3.5 text-center transition hover:border-primary/60 hover:bg-secondary/60 cursor-pointer"
                  >
                    <span className="flex size-10 items-center justify-center rounded-xl bg-secondary text-primary transition group-hover:bg-primary group-hover:text-primary-foreground">
                      <Icon className="size-5" />
                    </span>
                    <span className="text-xs font-medium leading-tight text-foreground">{opt.shortLabel}</span>
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <>
            <DialogHeader className="space-y-2">
              <div className="flex items-center justify-between gap-2 pr-6">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setStep("pick")}
                  className="-ml-2 h-8 px-2 text-xs text-muted-foreground hover:text-foreground"
                >
                  <ArrowLeft className="mr-1 size-3.5" />
                  Trocar
                </Button>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1 text-xs font-medium text-primary">
                  <CurrentIcon className="size-3.5" />
                  {currentOption.shortLabel}
                </span>
              </div>
              <DialogTitle className="font-display text-xl">
                Novo {currentOption.shortLabel.toLowerCase()}
              </DialogTitle>
            </DialogHeader>

            <form onSubmit={handleSubmit} className="space-y-4 pt-1">
              {/* Importação com IA disponível para todos os elementos */}
              <div className="rounded-xl border border-dashed border-primary/40 bg-secondary/40 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Sparkles className="size-4 shrink-0 text-primary" />
                    <span className="text-xs font-medium text-foreground truncate">
                      Importar documento com IA (opcional)
                    </span>
                  </div>
                  <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-card border px-3 py-1.5 text-xs font-medium hover:border-primary/60 transition-colors">
                    {ocrLoading ? (
                      <>
                        <Loader2 className="size-3.5 animate-spin text-primary" />
                        {ocrStatus}
                      </>
                    ) : (
                      <>
                        <Upload className="size-3.5 text-primary" />
                        PDF ou imagem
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
                        void handleDocumentOcrUpload(f, selectedId);
                      }}
                    />
                  </label>
                </div>
                {ocrFilledFile && (
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                    Preenchido a partir de <strong>{ocrFilledFile}</strong>. Valide os dados abaixo.
                  </p>
                )}
              </div>

              {/* ATIVIDADE */}
              {selectedId === "atividade" && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2 rounded-xl bg-secondary/50 p-1">
                    <button
                      type="button"
                      onClick={() => setActivityMode("normal")}
                      className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition cursor-pointer ${
                        activityMode === "normal"
                          ? "bg-card text-primary shadow-soft"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <Compass className="size-3.5" />
                      Atividade normal
                    </button>
                    <button
                      type="button"
                      onClick={() => setActivityMode("rota")}
                      className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition cursor-pointer ${
                        activityMode === "rota"
                          ? "bg-card text-primary shadow-soft"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <Route className="size-3.5" />
                      Rota (Origem / Destino)
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="add-act-title">
                      {activityMode === "rota" ? "Nome da rota *" : "Título *"}
                    </Label>
                    <Input
                      id="add-act-title"
                      autoFocus
                      required
                      placeholder={activityMode === "rota" ? "Ex.: Trajeto Gramado → Canela" : "Ex.: Passeio no Lago Negro"}
                      value={actForm.title}
                      onChange={(e) => setActForm((p) => ({ ...p, title: e.target.value }))}
                    />
                  </div>

                  {activityMode === "rota" && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <Label htmlFor="add-act-origin">Origem *</Label>
                        <Input
                          id="add-act-origin"
                          required
                          placeholder="Ex.: Gramado"
                          value={actForm.origin}
                          onChange={(e) => setActForm((p) => ({ ...p, origin: e.target.value }))}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="add-act-dest">Destino *</Label>
                        <Input
                          id="add-act-dest"
                          required
                          placeholder="Ex.: Canela"
                          value={actForm.destination}
                          onChange={(e) => setActForm((p) => ({ ...p, destination: e.target.value }))}
                        />
                      </div>
                    </div>
                  )}

                  {addToTimeline && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <Label>Dia</Label>
                        <Select value={actForm.date} onValueChange={(v) => setActForm((p) => ({ ...p, date: v }))}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__undated__">Sem data (Ideias)</SelectItem>
                            {days.map((d, idx) => (
                              <SelectItem key={d} value={d}>Dia {idx + 1} · {fmtLongDay(d)}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="add-act-time">Horário</Label>
                        <Input
                          id="add-act-time"
                          type="time"
                          value={actForm.time}
                          onChange={(e) => setActForm((p) => ({ ...p, time: e.target.value }))}
                        />
                      </div>
                    </div>
                  )}
                  {showMoreDetails && (
                    <div className="space-y-3 pt-1">
                      {activityMode === "normal" && (
                        <AddressWithMapsFields
                          addressLabel="Local"
                          address={actForm.location}
                          mapsUrl={actForm.maps_url}
                          onAddressChange={(v) => setActForm((p) => ({ ...p, location: v }))}
                          onMapsUrlChange={(v) => setActForm((p) => ({ ...p, maps_url: v }))}
                          destinationHint={destination}
                          addressId="add-act-loc"
                          mapsId="add-act-maps"
                        />
                      )}
                      <div className="space-y-1.5">
                        <Label htmlFor="add-act-cost">Custo estimado (R$)</Label>
                          <Input
                            id="add-act-cost"
                            type="number"
                            step="0.01"
                            placeholder="0,00"
                            value={actForm.cost}
                            onChange={(e) => setActForm((p) => ({ ...p, cost: e.target.value }))}
                          />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="add-act-site">Link da página / site (opcional)</Label>
                        <Input
                          id="add-act-site"
                          type="url"
                          placeholder="https://..."
                          value={actForm.site_url}
                          onChange={(e) => setActForm((p) => ({ ...p, site_url: e.target.value }))}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="add-act-notes">Observações</Label>
                        <Textarea
                          id="add-act-notes"
                          rows={2}
                          placeholder="Dicas ou anotações..."
                          value={actForm.notes}
                          onChange={(e) => setActForm((p) => ({ ...p, notes: e.target.value }))}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="add-act-files">Anexo (ingresso / comprovante)</Label>
                        <Input
                          id="add-act-files"
                          type="file"
                          multiple
                          accept=".pdf,image/*"
                          onChange={(e) => setActFiles(Array.from(e.target.files ?? []))}
                        />
                        {actFiles.length > 0 && (
                          <p className="text-xs text-muted-foreground">{actFiles.length} arquivo(s) selecionado(s)</p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* RESERVAS */}
              {resFields && (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="add-res-title">{resFields.title} *</Label>
                    <Input
                      id="add-res-title"
                      autoFocus
                      required
                      placeholder={resFields.placeholder}
                      value={resForm.title}
                      onChange={(e) => setResForm((p) => ({ ...p, title: e.target.value }))}
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="add-res-start">{resFields.start}</Label>
                      <Input
                        id="add-res-start"
                        type="datetime-local"
                        value={resForm.starts_at}
                        onChange={(e) => setResForm((p) => ({ ...p, starts_at: e.target.value }))}
                      />
                    </div>
                    {resFields.end ? (
                      <div className="space-y-1.5">
                        <Label htmlFor="add-res-end">{resFields.end}</Label>
                        <Input
                          id="add-res-end"
                          type="datetime-local"
                          value={resForm.ends_at}
                          onChange={(e) => setResForm((p) => ({ ...p, ends_at: e.target.value }))}
                        />
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <Label htmlFor="add-res-cost">Valor (R$)</Label>
                        <Input
                          id="add-res-cost"
                          type="number"
                          step="0.01"
                          placeholder="0,00"
                          value={resForm.cost}
                          onChange={(e) => setResForm((p) => ({ ...p, cost: e.target.value }))}
                        />
                      </div>
                    )}
                  </div>

                  {showMoreDetails && (
                    <div className="space-y-3 pt-1">
                      {resFields.end && (
                        <div className="space-y-1.5">
                          <Label htmlFor="add-res-cost">Valor (R$)</Label>
                          <Input
                            id="add-res-cost"
                            type="number"
                            step="0.01"
                            placeholder="0,00"
                            value={resForm.cost}
                            onChange={(e) => setResForm((p) => ({ ...p, cost: e.target.value }))}
                          />
                        </div>
                      )}
                      {(resFields.provider || resFields.code) && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {resFields.provider && (
                            <div className="space-y-1.5">
                              <Label htmlFor="add-res-provider">{resFields.provider}</Label>
                              <Input
                                id="add-res-provider"
                                value={resForm.provider}
                                onChange={(e) => setResForm((p) => ({ ...p, provider: e.target.value }))}
                              />
                            </div>
                          )}
                          {resFields.code && (
                            <div className="space-y-1.5">
                              <Label htmlFor="add-res-code">{resFields.code}</Label>
                              <Input
                                id="add-res-code"
                                value={resForm.confirmation_code}
                                onChange={(e) => setResForm((p) => ({ ...p, confirmation_code: e.target.value }))}
                              />
                            </div>
                          )}
                        </div>
                      )}
                      {resFields.address && (
                        <AddressWithMapsFields
                          addressLabel={resFields.address}
                          address={resForm.address}
                          mapsUrl={resForm.maps_url}
                          onAddressChange={(v) => setResForm((p) => ({ ...p, address: v }))}
                          onMapsUrlChange={(v) => setResForm((p) => ({ ...p, maps_url: v }))}
                          destinationHint={destination}
                          addressId="add-res-addr"
                          mapsId="add-res-maps"
                        />
                      )}
                      <div className="space-y-1.5">
                        <Label htmlFor="add-res-site">Link da página / site (opcional)</Label>
                        <Input
                          id="add-res-site"
                          type="url"
                          placeholder="https://..."
                          value={resForm.site_url}
                          onChange={(e) => setResForm((p) => ({ ...p, site_url: e.target.value }))}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="add-res-notes">Observações</Label>
                        <Textarea
                          id="add-res-notes"
                          rows={2}
                          placeholder="Dicas, regras, pedidos especiais ou anotações..."
                          value={resForm.notes}
                          onChange={(e) => setResForm((p) => ({ ...p, notes: e.target.value }))}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="add-res-files">Anexo (voucher / bilhete)</Label>
                        <Input
                          id="add-res-files"
                          type="file"
                          multiple
                          accept=".pdf,image/*"
                          onChange={(e) => setResFiles(Array.from(e.target.files ?? []))}
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* GASTO */}
              {selectedId === "gasto" && (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="add-exp-desc">Descrição *</Label>
                    <Input
                      id="add-exp-desc"
                      autoFocus
                      required
                      placeholder="Ex.: Jantar em família"
                      value={expForm.description}
                      onChange={(e) => setExpForm((p) => ({ ...p, description: e.target.value }))}
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="add-exp-amount">Valor (R$) *</Label>
                      <Input
                        id="add-exp-amount"
                        required
                        type="number"
                        step="0.01"
                        placeholder="0,00"
                        value={expForm.amount}
                        onChange={(e) => setExpForm((p) => ({ ...p, amount: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Categoria</Label>
                      <Select value={expForm.category} onValueChange={(v) => setExpForm((p) => ({ ...p, category: v }))}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {Object.entries(EXPENSE_CATEGORIES).map(([k, v]) => (
                            <SelectItem key={k} value={k}>{v}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  {showMoreDetails && (
                    <div className="space-y-1.5 pt-1">
                      <Label htmlFor="add-exp-paid">Pago por</Label>
                      <Input
                        id="add-exp-paid"
                        placeholder="Ex.: Pai, Mãe..."
                        value={expForm.paid_by}
                        onChange={(e) => setExpForm((p) => ({ ...p, paid_by: e.target.value }))}
                      />
                    </div>
                  )}
                </div>
              )}

              {/* CHECKLIST */}
              {selectedId === "checklist" && (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="add-chk-title">Item *</Label>
                    <Input
                      id="add-chk-title"
                      autoFocus
                      required
                      placeholder="Ex.: Carregador portátil"
                      value={chkForm.title}
                      onChange={(e) => setChkForm((p) => ({ ...p, title: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Categoria</Label>
                    <Select value={chkForm.kind} onValueChange={(v) => setChkForm((p) => ({ ...p, kind: v }))}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {CHECKLIST_CATEGORIES.map((c) => (
                          <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {showMoreDetails && (
                    <div className="space-y-1.5 pt-1">
                      <Label htmlFor="add-chk-owner">Responsável</Label>
                      <Input
                        id="add-chk-owner"
                        placeholder="Opcional"
                        value={chkForm.owner_name}
                        onChange={(e) => setChkForm((p) => ({ ...p, owner_name: e.target.value }))}
                      />
                    </div>
                  )}
                </div>
              )}

              {/* DOCUMENTO */}
              {selectedId === "documento" && (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <Label>Tipo do documento</Label>
                    <Select value={docForm.kind} onValueChange={(v) => setDocForm((p) => ({ ...p, kind: v }))}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {Object.entries(DOC_KINDS).map(([k, v]) => (
                          <SelectItem key={k} value={k}>{v}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="add-doc-file">Arquivo (PDF ou imagem) *</Label>
                    <Input
                      id="add-doc-file"
                      required={!docForm.file}
                      type="file"
                      accept=".pdf,image/*"
                      onChange={(e) => setDocForm((p) => ({ ...p, file: e.target.files?.[0] ?? null }))}
                    />
                    {docForm.file && (
                      <p className="text-xs text-muted-foreground">Selecionado: {docForm.file.name}</p>
                    )}
                  </div>
                </div>
              )}

              {/* EMERGÊNCIA */}
              {selectedId === "emergencia" && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="add-emg-name">Nome *</Label>
                      <Input
                        id="add-emg-name"
                        autoFocus
                        required
                        placeholder="Ex.: Hotel, SAMU"
                        value={emgForm.name}
                        onChange={(e) => setEmgForm((p) => ({ ...p, name: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="add-emg-phone">Telefone *</Label>
                      <Input
                        id="add-emg-phone"
                        required
                        type="tel"
                        placeholder="+55 ..."
                        value={emgForm.phone}
                        onChange={(e) => setEmgForm((p) => ({ ...p, phone: e.target.value }))}
                      />
                    </div>
                  </div>
                  {showMoreDetails && (
                    <div className="space-y-1.5 pt-1">
                      <Label htmlFor="add-emg-notes">Observação</Label>
                      <Input
                        id="add-emg-notes"
                        placeholder="Atendimento 24h, endereço..."
                        value={emgForm.notes}
                        onChange={(e) => setEmgForm((p) => ({ ...p, notes: e.target.value }))}
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Toggle discreto "+ Mais detalhes" */}
              {hasMoreDetails && (
                <button
                  type="button"
                  onClick={() => setShowMoreDetails((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-primary transition-colors cursor-pointer"
                >
                  {showMoreDetails ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
                  {showMoreDetails ? "Menos detalhes" : "Mais detalhes (opcional)"}
                </button>
              )}

              {/* Linha única: Exibir no roteiro? (oculto quando já veio de Ideias sem data ou Atividade, que já escolhe o dia/ideias acima) */}
              {defaultDate !== "__undated__" && selectedId !== "atividade" ? (
                <div className="space-y-2 border-t border-border/60 pt-3">
                  <div className="flex items-center justify-between gap-3">
                    <Label htmlFor="add-to-timeline" className="text-sm font-medium cursor-pointer">
                      Exibir no roteiro (timeline ou ideias)?
                    </Label>
                    <Switch
                      id="add-to-timeline"
                      checked={addToTimeline}
                      onCheckedChange={setAddToTimeline}
                    />
                  </div>

                  {addToTimeline && resFields && days.length > 0 && (
                    <Select value={resTimelineDay} onValueChange={setResTimelineDay}>
                      <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__from_start__">Usar data de {resFields.start.toLowerCase()}</SelectItem>
                        {days.map((d, idx) => (
                          <SelectItem key={d} value={d}>Dia {idx + 1} · {fmtLongDay(d)}</SelectItem>
                        ))}
                        <SelectItem value="__undated__">Sem data definida (Ideias)</SelectItem>
                      </SelectContent>
                    </Select>
                  )}

                  {addToTimeline && ["gasto", "checklist", "documento", "emergencia"].includes(selectedId) && (
                    <Select value={timelineDay} onValueChange={setTimelineDay}>
                      <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {days.map((d, idx) => (
                          <SelectItem key={d} value={d}>Dia {idx + 1} · {fmtLongDay(d)}</SelectItem>
                        ))}
                        <SelectItem value="__undated__">Sem data definida (Ideias)</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                </div>
              ) : defaultDate === "__undated__" && resFields && days.length > 0 ? (
                <div className="space-y-1.5 border-t border-border/60 pt-3">
                  <Label className="text-xs text-muted-foreground">Onde exibir no roteiro</Label>
                  <Select value={resTimelineDay} onValueChange={setResTimelineDay}>
                    <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__undated__">Ideias sem data</SelectItem>
                      <SelectItem value="__from_start__">Usar data de {resFields.start.toLowerCase()}</SelectItem>
                      {days.map((d, idx) => (
                        <SelectItem key={d} value={d}>Dia {idx + 1} · {fmtLongDay(d)}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : null}

              <DialogFooter className="gap-2 pt-1">
                <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={saving}>
                  Cancelar
                </Button>
                <Button type="submit" className="rounded-full" disabled={saving}>
                  {saving ? "Salvando…" : "Salvar"}
                </Button>
              </DialogFooter>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
