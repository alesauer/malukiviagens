import { useEffect, useState } from "react";
import { Paperclip } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { DocumentPreviewModal, type PreviewDocument } from "@/components/trip/DocumentPreviewModal";
import { AddressWithMapsFields } from "@/components/trip/AddressWithMapsFields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { createDocumentPreviewUrls, uploadTripDocument } from "@/lib/documents";
import { RESERVATION_KINDS } from "@/lib/format";
import { syncLinkedTimelineActivitiesOnReservationUpdate } from "@/lib/itinerary-sync";
import {
  applicableReservationValues,
  reservationFields,
  type ReservationKind,
} from "@/lib/reservation-fields";
import { useTripMutations, useTripRows } from "@/lib/trip-data";

export type ReservationRow = {
  id: string;
  kind: string;
  title: string;
  provider?: string | null;
  confirmation_code?: string | null;
  starts_at?: string | null;
  ends_at?: string | null;
  cost?: number | string | null;
  address?: string | null;
  maps_url?: string | null;
  paid?: boolean | null;
};

type Props = {
  reservation: ReservationRow | null;
  onClose: () => void;
  tripId: string;
  familyId?: string | undefined;
};

function isoToLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function ReservationDetailDialog({ reservation, onClose, tripId, familyId }: Props) {
  const m = useTripMutations("reservations", tripId, familyId);
  const { data: docs = [] } = useTripRows("documents", tripId);
  const qc = useQueryClient();

  const [form, setForm] = useState({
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
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<PreviewDocument | null>(null);

  useEffect(() => {
    if (!reservation) return;
    setForm({
      kind: (reservation.kind as ReservationKind) || "hospedagem",
      title: reservation.title || "",
      provider: reservation.provider || "",
      confirmation_code: reservation.confirmation_code || "",
      starts_at: isoToLocalInput(reservation.starts_at),
      ends_at: isoToLocalInput(reservation.ends_at),
      cost: reservation.cost && Number(reservation.cost) > 0 ? String(reservation.cost) : "",
      address: reservation.address || "",
      maps_url: reservation.maps_url || "",
      paid: Boolean(reservation.paid),
    });
  }, [reservation]);

  async function openDoc(doc: { file_path: string; title: string; file_name: string }) {
    try {
      setPreviewDoc(await createDocumentPreviewUrls(doc));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao abrir arquivo");
    }
  }

  async function handleAttach(files: File[]) {
    if (!reservation || !familyId || files.length === 0) return;
    setUploading(true);
    try {
      const docKind = form.kind === "seguro" ? "seguro" : "voucher";
      for (const file of files) {
        if (file.size > 25 * 1024 * 1024) {
          toast.error(`${file.name}: maior que 25 MB`);
          continue;
        }
        await uploadTripDocument({ familyId, tripId, file, kind: docKind, reservationId: reservation.id });
      }
      qc.invalidateQueries({ queryKey: ["documents", tripId] });
      toast.success("Anexo guardado!");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao anexar arquivo");
    } finally {
      setUploading(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!reservation) return;
    if (!form.title.trim()) {
      toast.error("Informe o título da reserva.");
      return;
    }
    setSaving(true);
    try {
      const values = applicableReservationValues(form.kind, form);
      await m.update.mutateAsync({
        id: reservation.id,
        title: form.title.trim(),
        provider: values.provider.trim() || null,
        confirmation_code: values.confirmation_code.trim() || null,
        starts_at: form.starts_at ? new Date(form.starts_at).toISOString() : null,
        ends_at: values.ends_at ? new Date(values.ends_at).toISOString() : null,
        cost: Number(form.cost || 0),
        address: values.address.trim() || null,
        maps_url: values.maps_url.trim() || null,
        paid: form.paid,
      });
      await syncLinkedTimelineActivitiesOnReservationUpdate({
        tripId,
        previous: {
          id: reservation.id,
          kind: reservation.kind,
          title: reservation.title,
          confirmation_code: reservation.confirmation_code,
        },
        next: {
          kind: form.kind,
          title: form.title.trim(),
          starts_at: form.starts_at,
          ends_at: values.ends_at,
          provider: values.provider,
          confirmation_code: values.confirmation_code,
          address: values.address,
          cost: Number(form.cost || 0),
        },
        qc,
      });
      toast.success("Reserva atualizada!");
      onClose();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao atualizar reserva.");
    } finally {
      setSaving(false);
    }
  }

  const fields = reservationFields(form.kind);
  const attachedDocs = reservation ? docs.filter((d) => d.reservation_id === reservation.id) : [];

  return (
    <>
      <Dialog open={!!reservation} onOpenChange={(v) => { if (!v) onClose(); }}>
        <DialogContent className="w-[calc(100vw-1.5rem)] sm:max-w-lg max-h-[88dvh] overflow-y-auto overflow-x-hidden p-4 sm:p-6">
          {reservation && (
            <>
              <DialogHeader>
                <DialogTitle className="font-display text-xl">
                  {RESERVATION_KINDS[reservation.kind] ?? "Reserva"} · Detalhes e edição
                </DialogTitle>
              </DialogHeader>
              <form onSubmit={handleSave} className="space-y-3 pt-1">
                <div className="space-y-1">
                  <Label htmlFor="res-det-title">{fields.title} *</Label>
                  <Input
                    id="res-det-title"
                    required
                    value={form.title}
                    onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                  />
                </div>

                {(fields.provider || fields.code) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {fields.provider && (
                      <div className="space-y-1">
                        <Label htmlFor="res-det-provider">{fields.provider}</Label>
                        <Input
                          id="res-det-provider"
                          value={form.provider}
                          onChange={(e) => setForm((p) => ({ ...p, provider: e.target.value }))}
                        />
                      </div>
                    )}
                    {fields.code && (
                      <div className="space-y-1">
                        <Label htmlFor="res-det-code">{fields.code}</Label>
                        <Input
                          id="res-det-code"
                          value={form.confirmation_code}
                          onChange={(e) => setForm((p) => ({ ...p, confirmation_code: e.target.value }))}
                        />
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="res-det-start">{fields.start}</Label>
                    <Input
                      id="res-det-start"
                      type="datetime-local"
                      value={form.starts_at}
                      onChange={(e) => setForm((p) => ({ ...p, starts_at: e.target.value }))}
                    />
                  </div>
                  {fields.end && (
                    <div className="space-y-1">
                      <Label htmlFor="res-det-end">{fields.end}</Label>
                      <Input
                        id="res-det-end"
                        type="datetime-local"
                        value={form.ends_at}
                        onChange={(e) => setForm((p) => ({ ...p, ends_at: e.target.value }))}
                      />
                    </div>
                  )}
                </div>

                {fields.address && (
                  <AddressWithMapsFields
                    addressLabel={fields.address}
                    address={form.address}
                    mapsUrl={form.maps_url}
                    onAddressChange={(v) => setForm((p) => ({ ...p, address: v }))}
                    onMapsUrlChange={(v) => setForm((p) => ({ ...p, maps_url: v }))}
                    addressId="res-det-addr"
                    mapsId="res-det-maps"
                  />
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                  <div className="space-y-1">
                    <Label htmlFor="res-det-cost">Valor (R$)</Label>
                    <Input
                      id="res-det-cost"
                      type="number"
                      step="0.01"
                      value={form.cost}
                      onChange={(e) => setForm((p) => ({ ...p, cost: e.target.value }))}
                    />
                  </div>
                  <div className="flex items-center justify-between rounded-xl border p-3 sm:mt-5">
                    <Label htmlFor="res-det-paid" className="cursor-pointer">Pago</Label>
                    <Switch
                      id="res-det-paid"
                      checked={form.paid}
                      onCheckedChange={(v) => setForm((p) => ({ ...p, paid: v }))}
                    />
                  </div>
                </div>

                <div className="space-y-2 rounded-xl border border-border/70 bg-secondary/30 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <Label className="text-xs font-medium">Arquivos anexados ({attachedDocs.length})</Label>
                    <label className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-card border px-2.5 py-1 text-xs font-medium hover:border-primary/50">
                      <Paperclip className="size-3" />
                      {uploading ? "Enviando…" : "Anexar arquivo"}
                      <input
                        type="file"
                        multiple
                        accept=".pdf,image/*"
                        disabled={uploading}
                        className="hidden"
                        onChange={(e) => {
                          const list = Array.from(e.target.files ?? []);
                          e.target.value = "";
                          void handleAttach(list);
                        }}
                      />
                    </label>
                  </div>
                  {attachedDocs.length === 0 ? (
                    <p className="text-xs text-muted-foreground">Nenhum arquivo anexado ainda.</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {attachedDocs.map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => openDoc(d)}
                          className="flex items-center gap-1.5 rounded-full bg-card border px-2.5 py-1 text-xs hover:border-primary/50 hover:text-primary transition-colors cursor-pointer"
                        >
                          <Paperclip className="size-3 shrink-0" />
                          <span className="truncate max-w-[200px]">{d.file_name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <DialogFooter className="gap-2 pt-2">
                  <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>
                    Cancelar
                  </Button>
                  <Button type="submit" className="rounded-full" disabled={saving}>
                    {saving ? "Salvando…" : "Salvar alterações"}
                  </Button>
                </DialogFooter>
              </form>
            </>
          )}
        </DialogContent>
      </Dialog>

      <DocumentPreviewModal doc={previewDoc} onClose={() => setPreviewDoc(null)} />
    </>
  );
}
