import { useState } from "react";
import {
  Bed,
  Bus,
  Car,
  Check,
  CheckSquare,
  ChevronsUpDown,
  Compass,
  FileText,
  PhoneCall,
  Plane,
  Shield,
  Ticket,
  Utensils,
  WalletCards,
  type LucideIcon,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { CHECKLIST_CATEGORIES } from "@/lib/checklist-template";
import { uploadTripDocument } from "@/lib/documents";
import { DOC_KINDS, EXPENSE_CATEGORIES, fmtLongDay, tripDays } from "@/lib/format";
import {
  HIDDEN_FROM_ITINERARY_TAG,
  applicableReservationValues,
  reservationFields,
  type ReservationKind,
} from "@/lib/reservation-fields";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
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
  label: string;
  group: string;
  icon: LucideIcon;
  defaultTimeline: boolean;
  reservationKind?: ReservationKind;
};

export const ADD_ITEM_OPTIONS: readonly OptionMeta[] = [
  { id: "atividade", label: "Roteiro · Atividade / Passeio", group: "Roteiro", icon: Compass, defaultTimeline: true },
  { id: "hospedagem", label: "Reservas · Hospedagem", group: "Reservas", icon: Bed, defaultTimeline: false, reservationKind: "hospedagem" },
  { id: "voo", label: "Reservas · Transporte (Voo)", group: "Reservas", icon: Plane, defaultTimeline: true, reservationKind: "voo" },
  { id: "onibus", label: "Reservas · Transporte (Ônibus / Trem)", group: "Reservas", icon: Bus, defaultTimeline: true, reservationKind: "onibus" },
  { id: "carro", label: "Reservas · Transporte (Aluguel de carro)", group: "Reservas", icon: Car, defaultTimeline: false, reservationKind: "carro" },
  { id: "restaurante", label: "Reservas · Restaurante", group: "Reservas", icon: Utensils, defaultTimeline: true, reservationKind: "restaurante" },
  { id: "ingresso", label: "Reservas · Ingresso / Atração", group: "Reservas", icon: Ticket, defaultTimeline: true, reservationKind: "ingresso" },
  { id: "gasto", label: "Financeiro · Gasto", group: "Financeiro", icon: WalletCards, defaultTimeline: false },
  { id: "checklist", label: "Preparação · Checklist e malas", group: "Preparação", icon: CheckSquare, defaultTimeline: false },
  { id: "documento", label: "Preparação · Documento", group: "Preparação", icon: FileText, defaultTimeline: false },
  { id: "seguro", label: "Preparação · Seguro-viagem", group: "Preparação", icon: Shield, defaultTimeline: false, reservationKind: "seguro" },
  { id: "emergencia", label: "Mais · Contato de emergência", group: "Mais", icon: PhoneCall, defaultTimeline: false },
];

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tripId: string;
  familyId?: string | undefined;
  tripStart: string;
  tripEnd: string;
};

export function AddTripItemDialog({ open, onOpenChange, tripId, familyId, tripStart, tripEnd }: Props) {
  const qc = useQueryClient();
  const days = tripDays(tripStart, tripEnd);

  const [comboOpen, setComboOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<AddItemOptionId>("atividade");
  const [addToTimeline, setAddToTimeline] = useState(true);
  const [timelineDay, setTimelineDay] = useState<string>(days[0] ?? "__undated__");
  const [saving, setSaving] = useState(false);

  // Atividade
  const [actForm, setActForm] = useState({ title: "", date: days[0] ?? "__undated__", time: "", location: "", cost: "", notes: "" });

  // Reserva
  const [resForm, setResForm] = useState({ title: "", provider: "", confirmation_code: "", starts_at: "", ends_at: "", cost: "", address: "", maps_url: "" });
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

  const currentOption = ADD_ITEM_OPTIONS.find((o) => o.id === selectedId) ?? ADD_ITEM_OPTIONS[0]!;
  const CurrentIcon = currentOption.icon;
  const resFields = currentOption.reservationKind ? reservationFields(currentOption.reservationKind) : null;

  function resetAll(nextId: AddItemOptionId = "atividade") {
    const opt = ADD_ITEM_OPTIONS.find((o) => o.id === nextId) ?? ADD_ITEM_OPTIONS[0]!;
    setSelectedId(nextId);
    setAddToTimeline(opt.defaultTimeline);
    setTimelineDay(days[0] ?? "__undated__");
    setActForm({ title: "", date: days[0] ?? "__undated__", time: "", location: "", cost: "", notes: "" });
    setResForm({ title: "", provider: "", confirmation_code: "", starts_at: "", ends_at: "", cost: "", address: "", maps_url: "" });
    setResFiles([]);
    setResTimelineDay("__from_start__");
    setExpForm({ description: "", category: "alimentacao", amount: "", paid_by: "" });
    setChkForm({ kind: CHECKLIST_CATEGORIES[0]?.id ?? "antes_viagem", title: "", owner_name: "" });
    setDocForm({ kind: "voucher", file: null });
    setEmgForm({ name: "", phone: "", notes: "" });
  }

  function handleSelectOption(id: AddItemOptionId) {
    const opt = ADD_ITEM_OPTIONS.find((o) => o.id === id) ?? ADD_ITEM_OPTIONS[0]!;
    setSelectedId(id);
    setAddToTimeline(opt.defaultTimeline);
    setComboOpen(false);
  }

  function handleOpenChange(next: boolean) {
    if (!next) {
      setComboOpen(false);
    } else {
      resetAll("atividade");
    }
    onOpenChange(next);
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
        if (!actForm.title.trim()) {
          toast.error("Informe o título da atividade.");
          setSaving(false);
          return;
        }
        const targetDate = addToTimeline && actForm.date !== "__undated__" ? actForm.date : null;
        const rawNotes = actForm.notes.trim();
        const notes = addToTimeline
          ? rawNotes || null
          : [rawNotes, HIDDEN_FROM_ITINERARY_TAG].filter(Boolean).join(" ");

        const { error } = await supabase.from("activities").insert({
          trip_id: tripId,
          family_id: familyId,
          title: actForm.title.trim(),
          date: targetDate,
          time: addToTimeline && actForm.time ? `${actForm.time}:00` : null,
          location: actForm.location.trim() || null,
          estimated_cost: actForm.cost ? Number(actForm.cost) : 0,
          notes,
        });
        if (error) throw error;
        qc.invalidateQueries({ queryKey: ["activities", tripId] });
        toast.success(addToTimeline ? "Atividade adicionada à timeline!" : "Atividade salva fora da timeline!");
      } else if (currentOption.reservationKind) {
        if (!resForm.title.trim()) {
          toast.error("Informe o título da reserva.");
          setSaving(false);
          return;
        }
        const kind = currentOption.reservationKind;
        const fields = reservationFields(kind);
        const values = applicableReservationValues(kind, resForm);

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
            notes: HIDDEN_FROM_ITINERARY_TAG,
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
          let actDate: string | null = null;
          let actTime: string | null = null;
          if (resForm.starts_at && resForm.starts_at.includes("T")) {
            const [dPart, tPart] = resForm.starts_at.split("T");
            actDate = dPart || null;
            actTime = tPart ? `${tPart.slice(0, 5)}:00` : null;
          }
          if (resTimelineDay === "__undated__") {
            actDate = null;
          } else if (resTimelineDay !== "__from_start__") {
            actDate = resTimelineDay;
          }
          const noteParts = [
            values.provider ? `${fields.provider}: ${values.provider}` : null,
            values.confirmation_code ? `Cód. ${values.confirmation_code}` : null,
          ].filter(Boolean);

          const { error: actErr } = await supabase.from("activities").insert({
            trip_id: tripId,
            family_id: familyId,
            title: resForm.title.trim(),
            date: actDate,
            time: actTime,
            location: values.address.trim() || null,
            estimated_cost: Number(resForm.cost || 0),
            notes: noteParts.length ? noteParts.join(" · ") : null,
          });
          if (actErr) throw actErr;
          qc.invalidateQueries({ queryKey: ["activities", tripId] });
        }

        qc.invalidateQueries({ queryKey: ["reservations", tripId] });
        toast.success(addToTimeline ? "Reserva salva e adicionada à timeline!" : "Reserva salva!");
      } else if (selectedId === "gasto") {
        if (!expForm.description.trim() || !expForm.amount) {
          toast.error("Informe a descrição e o valor do gasto.");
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
        toast.success(addToTimeline ? "Item salvo no checklist e na timeline!" : "Item adicionado ao checklist!");
      } else if (selectedId === "documento") {
        if (!docForm.file) {
          toast.error("Selecione um arquivo para enviar.");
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
        toast.success(addToTimeline ? "Documento guardado e adicionado à timeline!" : "Documento guardado!");
      } else if (selectedId === "emergencia") {
        if (!emgForm.name.trim() || !emgForm.phone.trim()) {
          toast.error("Informe o nome e o telefone do contato.");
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
        toast.success(addToTimeline ? "Contato salvo e adicionado à timeline!" : "Contato de emergência adicionado!");
      }

      onOpenChange(false);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Não foi possível salvar.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="w-[calc(100vw-1.5rem)] sm:max-w-lg max-h-[88dvh] overflow-y-auto overflow-x-hidden p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle className="font-display text-xl sm:text-2xl">Adicionar à viagem</DialogTitle>
          <DialogDescription>
            Escolha o tipo de informação e defina se ela deve aparecer na timeline.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Combobox de Tipo */}
          <div className="space-y-1.5">
            <Label>O que deseja adicionar?</Label>
            <Popover open={comboOpen} onOpenChange={setComboOpen}>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  role="combobox"
                  aria-expanded={comboOpen}
                  className="w-full justify-between font-normal"
                >
                  <span className="flex items-center gap-2 truncate">
                    <CurrentIcon className="size-4 shrink-0 text-primary" />
                    <span className="truncate">{currentOption.label}</span>
                  </span>
                  <ChevronsUpDown className="ml-2 size-4 shrink-0 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
                <Command>
                  <CommandInput placeholder="Buscar categoria ou tipo..." />
                  <CommandList>
                    <CommandEmpty>Nenhuma opção encontrada.</CommandEmpty>
                    {["Roteiro", "Reservas", "Financeiro", "Preparação", "Mais"].map((group) => (
                      <CommandGroup key={group} heading={group}>
                        {ADD_ITEM_OPTIONS.filter((o) => o.group === group).map((opt) => {
                          const Icon = opt.icon;
                          const isSelected = opt.id === selectedId;
                          return (
                            <CommandItem
                              key={opt.id}
                              value={opt.label}
                              onSelect={() => handleSelectOption(opt.id)}
                            >
                              <Icon className="mr-2 size-4 text-primary" />
                              <span className="flex-1">{opt.label}</span>
                              <Check className={cn("size-4", isSelected ? "opacity-100" : "opacity-0")} />
                            </CommandItem>
                          );
                        })}
                      </CommandGroup>
                    ))}
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
          </div>

          {/* Campos: Atividade */}
          {selectedId === "atividade" && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="add-act-title">Título da atividade *</Label>
                <Input
                  id="add-act-title"
                  required
                  placeholder="Ex.: Passeio no Lago Negro"
                  value={actForm.title}
                  onChange={(e) => setActForm((p) => ({ ...p, title: e.target.value }))}
                />
              </div>
              {addToTimeline && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>Dia da viagem</Label>
                    <Select value={actForm.date} onValueChange={(v) => setActForm((p) => ({ ...p, date: v }))}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__undated__">Sem data definida (Ideias)</SelectItem>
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
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="add-act-loc">Local / Endereço</Label>
                  <Input
                    id="add-act-loc"
                    placeholder="Ex.: Centro"
                    value={actForm.location}
                    onChange={(e) => setActForm((p) => ({ ...p, location: e.target.value }))}
                  />
                </div>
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
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="add-act-notes">Observações</Label>
                <Textarea
                  id="add-act-notes"
                  rows={2}
                  placeholder="Detalhes, dicas, ingressos..."
                  value={actForm.notes}
                  onChange={(e) => setActForm((p) => ({ ...p, notes: e.target.value }))}
                />
              </div>
            </div>
          )}

          {/* Campos: Reservas (Hospedagem, Transporte, Restaurante, Ingresso, Seguro) */}
          {resFields && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="add-res-title">{resFields.title} *</Label>
                <Input
                  id="add-res-title"
                  required
                  placeholder={resFields.placeholder}
                  value={resForm.title}
                  onChange={(e) => setResForm((p) => ({ ...p, title: e.target.value }))}
                />
              </div>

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
                {resFields.end && (
                  <div className="space-y-1.5">
                    <Label htmlFor="add-res-end">{resFields.end}</Label>
                    <Input
                      id="add-res-end"
                      type="datetime-local"
                      value={resForm.ends_at}
                      onChange={(e) => setResForm((p) => ({ ...p, ends_at: e.target.value }))}
                    />
                  </div>
                )}
              </div>

              {resFields.address && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="add-res-addr">{resFields.address}</Label>
                    <Input
                      id="add-res-addr"
                      value={resForm.address}
                      onChange={(e) => setResForm((p) => ({ ...p, address: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="add-res-maps">Link Google Maps</Label>
                    <Input
                      id="add-res-maps"
                      placeholder="https://maps.google.com/..."
                      value={resForm.maps_url}
                      onChange={(e) => setResForm((p) => ({ ...p, maps_url: e.target.value }))}
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
            </div>
          )}

          {/* Campos: Gasto */}
          {selectedId === "gasto" && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="add-exp-desc">Descrição *</Label>
                <Input
                  id="add-exp-desc"
                  required
                  placeholder="Ex.: Jantar em família"
                  value={expForm.description}
                  onChange={(e) => setExpForm((p) => ({ ...p, description: e.target.value }))}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="add-exp-paid">Pago por (opcional)</Label>
                <Input
                  id="add-exp-paid"
                  placeholder="Ex.: Pai, Mãe..."
                  value={expForm.paid_by}
                  onChange={(e) => setExpForm((p) => ({ ...p, paid_by: e.target.value }))}
                />
              </div>
            </div>
          )}

          {/* Campos: Checklist */}
          {selectedId === "checklist" && (
            <div className="space-y-3">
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
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_140px] gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="add-chk-title">Item *</Label>
                  <Input
                    id="add-chk-title"
                    required
                    placeholder="Ex.: Carregador portátil"
                    value={chkForm.title}
                    onChange={(e) => setChkForm((p) => ({ ...p, title: e.target.value }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="add-chk-owner">Responsável</Label>
                  <Input
                    id="add-chk-owner"
                    placeholder="Opcional"
                    value={chkForm.owner_name}
                    onChange={(e) => setChkForm((p) => ({ ...p, owner_name: e.target.value }))}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Campos: Documento */}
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
                  required
                  type="file"
                  accept=".pdf,image/*"
                  onChange={(e) => setDocForm((p) => ({ ...p, file: e.target.files?.[0] ?? null }))}
                />
              </div>
            </div>
          )}

          {/* Campos: Emergência */}
          {selectedId === "emergencia" && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="add-emg-name">Nome *</Label>
                  <Input
                    id="add-emg-name"
                    required
                    placeholder="Ex.: Hotel, Consulado, SAMU"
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
              <div className="space-y-1.5">
                <Label htmlFor="add-emg-notes">Observação</Label>
                <Input
                  id="add-emg-notes"
                  placeholder="Atendimento 24h, endereço..."
                  value={emgForm.notes}
                  onChange={(e) => setEmgForm((p) => ({ ...p, notes: e.target.value }))}
                />
              </div>
            </div>
          )}

          {/* Pergunta obrigatória: Vai para a timeline? */}
          <div className="rounded-xl border border-border/70 bg-secondary/40 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="space-y-0.5">
                <Label htmlFor="add-to-timeline" className="text-sm font-medium cursor-pointer">
                  Vai para a timeline?
                </Label>
                <p className="text-xs text-muted-foreground">
                  {addToTimeline
                    ? "Será exibido na linha do tempo cronológica da viagem."
                    : "Ficará salvo apenas na seção correspondente abaixo da timeline."}
                </p>
              </div>
              <Switch
                id="add-to-timeline"
                checked={addToTimeline}
                onCheckedChange={setAddToTimeline}
              />
            </div>

            {addToTimeline && resFields && days.length > 0 && (
              <div className="space-y-1 pt-1">
                <Label className="text-xs">Dia na timeline</Label>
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
              </div>
            )}

            {addToTimeline && ["gasto", "checklist", "documento", "emergencia"].includes(selectedId) && (
              <div className="space-y-1 pt-1">
                <Label className="text-xs">Dia na timeline</Label>
                <Select value={timelineDay} onValueChange={setTimelineDay}>
                  <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {days.map((d, idx) => (
                      <SelectItem key={d} value={d}>Dia {idx + 1} · {fmtLongDay(d)}</SelectItem>
                    ))}
                    <SelectItem value="__undated__">Sem data definida (Ideias)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          <DialogFooter className="gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={saving}>
              Cancelar
            </Button>
            <Button type="submit" className="rounded-full" disabled={saving}>
              {saving ? "Salvando…" : "Salvar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
