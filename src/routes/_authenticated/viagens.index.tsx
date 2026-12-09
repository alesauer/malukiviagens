import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, Camera, Check, ChevronDown, ChevronUp, Images, Loader2, MapPin, Plus, Plane, RefreshCw, Search, Sparkles, Trash2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useFamily } from "@/lib/family";
import { CATEGORIES, brl, daysUntil, fmtDate, tripLength, tripPhase } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useTripCover } from "@/lib/album-cover";
import { useFlagDetector } from "@/lib/flags";
import { LocationFlagBadge, InlineFlagIcon, TripFlagTitle } from "@/components/trip/LocationFlagBadge";
import { createDefaultTripChecklist } from "@/lib/checklist-template";
import { TripWeatherPreview } from "@/components/trip/TripWeatherPreview";
import { TripCountdownBadge } from "@/components/trip/TripCountdownBadge";
import { dispatchTripWebhook } from "@/lib/webhook.functions";
import {
  searchTripCoverSuggestions,
  uploadTripCoverFromUrl,
  type CoverSuggestion,
} from "@/lib/cover.functions";
import {
  addDaysToIso,
  buildDestinationItineraryActivities,
  buildTripDescriptionWithDestinations,
  createEmptyDestination,
  diffDaysIso,
  formatDestinationsSummary,
  type TripDestinationDraft,
} from "@/lib/trip-destinations";

export const Route = createFileRoute("/_authenticated/viagens/")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Minhas viagens — Maluki Viagens" },
      { name: "description", content: "Suas próximas viagens e as que já aconteceram." },
      { property: "og:title", content: "Minhas viagens — Maluki Viagens" },
      { property: "og:description", content: "Suas próximas viagens e as que já aconteceram." },
    ],
  }),
  component: TripsPage,
});

function useTrips() {
  return useQuery({
    queryKey: ["trips"],
    queryFn: async () => {
      const { data, error } = await supabase.from("trips").select("*").order("start_date");
      if (error) throw error;
      return data;
    },
  });
}

function TripsPage() {
  const { data: family } = useFamily();
  const { data: trips, isLoading } = useTrips();
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();

  const filteredTrips = (trips ?? []).filter((t) => {
    if (!query) return true;
    const catLabel = (CATEGORIES[t.category] ?? t.category).toLowerCase();
    return (
      t.title.toLowerCase().includes(query) ||
      (t.main_destination && t.main_destination.toLowerCase().includes(query)) ||
      catLabel.includes(query) ||
      t.start_date.includes(query) ||
      t.end_date.includes(query)
    );
  });

  const upcoming = filteredTrips.filter((t) => tripPhase(t.start_date, t.end_date) !== "realizada");
  const past = filteredTrips.filter((t) => tripPhase(t.start_date, t.end_date) === "realizada").reverse();
  const next = upcoming[0];
  const firstName = family?.userName.split(" ")[0];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs sm:text-sm text-muted-foreground">Olá{firstName ? `, ${firstName}` : ""} 👋</p>
          <h1 className="text-3xl sm:text-4xl font-semibold font-display tracking-tight">Suas viagens</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          {(trips ?? []).length > 0 && (
            <div className="relative flex-1 sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar viagem, destino ou ano..."
                className="pl-9 pr-8 rounded-full"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label="Limpar busca"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="size-4" />
                </button>
              )}
            </div>
          )}
          {family?.role === "admin" && <NewTripDialog />}
        </div>
      </div>

      {isLoading ? (
        <Skeleton className="h-56 rounded-3xl" />
      ) : query && filteredTrips.length === 0 ? (
        <div className="rounded-3xl border border-dashed bg-card p-10 text-center space-y-3">
          <Search className="mx-auto size-8 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            Nenhuma viagem encontrada para <strong>"{search}"</strong>.
          </p>
          <Button type="button" variant="outline" size="sm" onClick={() => setSearch("")} className="rounded-full">
            Limpar busca
          </Button>
        </div>
      ) : next ? (
        <NextTripHero trip={next} />
      ) : !query && past.length === 0 ? (
        <EmptyState />
      ) : null}

      {upcoming.length > 1 && (
        <section>
          <h2 className="mb-4 text-2xl font-semibold">Também planejadas</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {upcoming.slice(1).map((t) => <TripCard key={t.id} trip={t} />)}
          </div>
        </section>
      )}
      {past.length > 0 && (
        <section>
          <h2 className="mb-4 text-2xl font-semibold">Memórias</h2>
          <Timeline trips={past} />
        </section>
      )}
    </div>
  );
}

type Trip = NonNullable<ReturnType<typeof useTrips>["data"]>[number];

function Timeline({ trips }: { trips: Trip[] }) {
  const years = Array.from(new Set(trips.map((t) => t.start_date.slice(0, 4))));
  return (
    <ol className="relative ml-3 border-l-2 border-primary/25 md:ml-16">
      {years.map((y) => (
        <li key={y} className="pb-6">
          <div className="relative -ml-3 mb-3 flex items-center gap-3 md:-ml-[4.6rem]">
            <span className="hidden w-14 text-right font-display text-xl font-semibold text-primary md:block">{y}</span>
            <span className="size-5 shrink-0 rounded-full border-4 border-background bg-primary shadow-soft" />
            <span className="font-display text-xl font-semibold text-primary md:hidden">{y}</span>
          </div>
          <ul className="space-y-3 pl-6">
            {trips.filter((t) => t.start_date.startsWith(y)).map((t) => <TimelineItem key={t.id} t={t} />)}
          </ul>
        </li>
      ))}
    </ol>
  );
}

function TimelineItem({ t }: { t: Trip }) {
  const cover = useTripCover(t.cover_path);
  return (
              <li className="relative">
                <span className="absolute -left-[1.95rem] top-5 size-2.5 rounded-full bg-accent" />
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4 shadow-soft transition hover:border-primary/40">
                  {cover && <img src={cover} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-16 shrink-0 rounded-xl object-cover" />}
                  <Link to="/viagens/$id" params={{ id: t.id }} className="min-w-0 flex-1">
                    <p className="text-xs text-muted-foreground">
                      {fmtDate(t.start_date, { day: "2-digit", month: "short" })}
                      {t.end_date !== t.start_date && ` – ${fmtDate(t.end_date, { day: "2-digit", month: "short" })}`}
                    </p>
                    <h3 className="text-lg font-semibold hover:text-primary">
                      <TripFlagTitle title={t.title} destination={t.main_destination} />
                    </h3>
                    {t.main_destination && <p className="flex items-center gap-1 text-sm text-muted-foreground"><MapPin className="size-3.5" />{t.main_destination}</p>}
                  </Link>
                  {t.photos_url && (
                    <Button asChild variant="secondary" size="sm" className="rounded-full">
                      <a href={t.photos_url} target="_blank" rel="noreferrer"><Images /> Fotos</a>
                    </Button>
                  )}
                </div>
              </li>
  );
}

function NextTripHero({ trip }: { trip: Trip }) {
  const d = daysUntil(trip.start_date);
  const phase = tripPhase(trip.start_date, trip.end_date);
  const cover = useTripCover(trip.cover_path);
  return (
    <Link
      to="/viagens/$id"
      params={{ id: trip.id }}
      style={
        cover
          ? {
              backgroundImage: `linear-gradient(to top, rgb(0 0 0 / 0.75), rgb(0 0 0 / 0.25)), url("${cover}")`,
              backgroundSize: "cover",
              backgroundPosition: "center",
            }
          : undefined
      }
      className="group block overflow-hidden rounded-3xl bg-sunset p-5 sm:p-8 md:p-10 text-primary-foreground shadow-lift transition hover:-translate-y-0.5"
    >
      <p className="text-xs sm:text-sm font-medium uppercase tracking-widest opacity-80">
        {phase === "em_andamento" ? "Acontecendo agora" : "Próxima viagem"}
      </p>
      <div className="mt-3 sm:mt-4 flex flex-wrap items-end justify-between gap-4 sm:gap-6">
        <div className="min-w-0 flex-1">
          <h2 className="text-2xl sm:text-4xl md:text-5xl font-semibold break-words leading-tight">
            <TripFlagTitle title={trip.title} destination={trip.main_destination} />
          </h2>
          <p className="mt-2 sm:mt-3 flex items-center gap-1.5 sm:gap-2 text-xs sm:text-base opacity-90 flex-wrap">
            {trip.main_destination && <><MapPin className="size-3.5 sm:size-4 shrink-0" /> {trip.main_destination} · </>}
            {fmtDate(trip.start_date)} – {fmtDate(trip.end_date)} · {tripLength(trip.start_date, trip.end_date)} dias
          </p>
        </div>
        {phase === "futura" && (
          <div className="text-left sm:text-right shrink-0">
            <div className="font-display text-4xl sm:text-6xl font-semibold leading-none">{d}</div>
            <div className="text-xs sm:text-sm opacity-80">{d === 1 ? "dia para ir" : "dias para ir"}</div>
          </div>
        )}
      </div>
      <p className="mt-4 sm:mt-6 text-xs sm:text-sm font-medium opacity-90 group-hover:underline">Abrir planejamento →</p>
    </Link>
  );
}

function TripCard({ trip }: { trip: Trip }) {
  const cover = useTripCover(trip.cover_path);
  return (
    <Link to="/viagens/$id" params={{ id: trip.id }} className="block overflow-hidden rounded-2xl border bg-card shadow-soft transition hover:-translate-y-0.5 hover:border-primary/40">
      {cover && <img src={cover} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-40 w-full object-cover" />}
      <div className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-medium">{CATEGORIES[trip.category] ?? trip.category}</span>
        <TripCountdownBadge startDate={trip.start_date} endDate={trip.end_date} />
      </div>
      <h3 className="mt-3 text-xl font-semibold">
        <TripFlagTitle title={trip.title} destination={trip.main_destination} />
      </h3>
      <p className="mt-1 text-sm text-muted-foreground">
        {trip.main_destination ? `${trip.main_destination} · ` : ""}
        {fmtDate(trip.start_date, { day: "2-digit", month: "short", year: "numeric" })}
      </p>
      {Number(trip.budget) > 0 && <p className="mt-3 text-sm">Orçamento {brl(trip.budget)}</p>}
      </div>
    </Link>
  );
}

function EmptyState() {
  return (
    <div className="rounded-3xl border border-dashed bg-card p-12 text-center">
      <Plane className="mx-auto size-10 text-accent" />
      <h2 className="mt-4 text-2xl font-semibold">Nenhuma viagem ainda</h2>
      <p className="mx-auto mt-2 max-w-sm text-muted-foreground">Crie a primeira e comece a montar o roteiro, as reservas e o orçamento.</p>
      {family?.role === "admin" && (
        <div className="mt-6 flex justify-center"><NewTripDialog /></div>
      )}
    </div>
  );
}

type TripCreationMode = "choose" | "planned" | "past";

function localTodayIso() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function NewTripDialog() {
  const { data: family } = useFamily();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const dispatchWebhook = useServerFn(dispatchTripWebhook);
  const searchCoversFn = useServerFn(searchTripCoverSuggestions);
  const uploadCoverFn = useServerFn(uploadTripCoverFromUrl);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<TripCreationMode>("choose");
  const [showPastExtras, setShowPastExtras] = useState(false);
  const [notifyFamilyOnPast, setNotifyFamilyOnPast] = useState(false);
  const [titleTouched, setTitleTouched] = useState(false);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverSuggestions, setCoverSuggestions] = useState<CoverSuggestion[]>([]);
  const [coversLoading, setCoversLoading] = useState(false);
  const [selectedCoverUrl, setSelectedCoverUrl] = useState<string | null>(null);
  const [autoChecklist, setAutoChecklist] = useState(true);
  const [form, setForm] = useState({
    title: "",
    start_date: "",
    end_date: "",
    category: "ferias",
    budget: "",
    description: "",
    photos_url: "",
  });
  const [destinations, setDestinations] = useState<TripDestinationDraft[]>(() => [createEmptyDestination()]);

  const todayIso = localTodayIso();

  function resetForm(nextMode: TripCreationMode = "choose") {
    setCoverFile(null);
    setSelectedCoverUrl(null);
    setCoverSuggestions([]);
    setForm({
      title: "",
      start_date: "",
      end_date: "",
      category: "ferias",
      budget: "",
      description: "",
      photos_url: "",
    });
    setDestinations([createEmptyDestination()]);
    setTitleTouched(false);
    setShowPastExtras(false);
    setNotifyFamilyOnPast(false);
    setAutoChecklist(nextMode !== "past");
    setMode(nextMode);
  }

  const combinedDestinations = formatDestinationsSummary(destinations);
  const firstDestination = destinations.find((d) => d.name.trim())?.name.trim() || "";
  const coverSearchQuery = (combinedDestinations || form.title).trim();

  const { flag, loading: flagLoading } = useFlagDetector(form.title, combinedDestinations);

  async function fetchCoverSuggestions(queryText: string) {
    if (queryText.length < 3) {
      setCoverSuggestions([]);
      return;
    }
    setCoversLoading(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await searchCoversFn({ data: { query: queryText }, headers });
      setCoverSuggestions(res.items || []);
    } catch {
      setCoverSuggestions([]);
    } finally {
      setCoversLoading(false);
    }
  }

  useEffect(() => {
    if (!open || coverSearchQuery.length < 3) {
      if (coverSearchQuery.length < 3) setCoverSuggestions([]);
      return;
    }
    const timer = setTimeout(() => {
      void fetchCoverSuggestions(coverSearchQuery);
    }, 650);
    return () => clearTimeout(timer);
  }, [open, coverSearchQuery]);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm({ ...form, [k]: e.target.value });

  function updateDestination(destId: string, patch: Partial<TripDestinationDraft>) {
    setDestinations((prev) =>
      prev.map((d) => {
        if (d.id !== destId) return d;
        const next = { ...d, ...patch };
        if ("days" in patch && next.start_date) {
          const daysNum = Number(patch.days);
          if (Number.isFinite(daysNum) && daysNum > 0) {
            next.end_date = addDaysToIso(next.start_date, daysNum);
          }
        } else if (("start_date" in patch || "end_date" in patch) && next.start_date && next.end_date) {
          const diff = diffDaysIso(next.start_date, next.end_date);
          if (diff !== null) {
            next.days = String(diff);
          }
        }
        return next;
      }),
    );
  }

  function addDestinationRow() {
    setDestinations((prev) => {
      const last = prev[prev.length - 1];
      const nextStart = last?.end_date || form.start_date || "";
      return [...prev, createEmptyDestination(nextStart)];
    });
  }

  function removeDestinationRow(destId: string) {
    setDestinations((prev) => (prev.length > 1 ? prev.filter((d) => d.id !== destId) : prev));
  }

  const create = useMutation({
    mutationFn: async (opts?: { keepOpen?: boolean }) => {
      if (!family) throw new Error("Família não carregada");
      const currentMode = mode === "past" ? "past" : "planned";
      if (!form.title.trim()) throw new Error("Informe o nome ou local da viagem");
      if (!form.start_date || !form.end_date) throw new Error("Informe as datas de ida e volta");
      if (form.end_date < form.start_date) throw new Error("A volta precisa ser depois da ida");
      if (currentMode === "past" && form.end_date > todayIso) {
        throw new Error("Para viagens já realizadas, a data de volta não pode ser futura.");
      }
      for (const d of destinations) {
        if (d.start_date && d.end_date && d.end_date < d.start_date) {
          throw new Error(`No destino "${d.name || "sem nome"}", a saída precisa ser depois da chegada`);
        }
      }
      let cover_path: string | null = null;
      if (coverFile) {
        cover_path = `${family.id}/covers/${crypto.randomUUID()}-${coverFile.name.replace(/[^\w.-]/g, "_")}`;
        const up = await supabase.storage.from("documents").upload(cover_path, coverFile, { contentType: coverFile.type });
        if (up.error) throw up.error;
      } else if (selectedCoverUrl) {
        const { data: sessionData } = await supabase.auth.getSession();
        const token = sessionData.session?.access_token;
        const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
        const upRes = await uploadCoverFn({
          data: { familyId: family.id, imageUrl: selectedCoverUrl },
          headers,
        });
        cover_path = upRes.coverPath;
      }
      const mainDestinationValue = formatDestinationsSummary(destinations) || null;
      const descriptionValue = buildTripDescriptionWithDestinations(form.description, destinations) || null;

      const { data, error } = await supabase
        .from("trips")
        .insert({
          title: form.title.trim(),
          main_destination: mainDestinationValue,
          start_date: form.start_date,
          end_date: form.end_date,
          category: form.category,
          budget: Number(form.budget || 0),
          description: descriptionValue,
          photos_url: form.photos_url.trim() || null,
          cover_path,
          family_id: family.id,
          created_by: family.userId,
        })
        .select("id")
        .single();
      if (error) throw error;

      // Lançar automaticamente no roteiro as datas de chegada/saída de cada destino informado
      const destinationActivities = buildDestinationItineraryActivities(data.id, family.id, destinations);
      if (destinationActivities.length > 0) {
        const { error: actErr } = await supabase.from("activities").insert(destinationActivities);
        if (actErr) {
          console.error("Erro ao lançar destinos no roteiro:", actErr);
        }
      }

      // Gerar automaticamente o checklist de preparativos e malas apenas em viagens programadas
      const generatedChecklist = currentMode === "planned" && autoChecklist;
      if (generatedChecklist) {
        try {
          await createDefaultTripChecklist(data.id, family.id, {
            title: form.title.trim(),
            destination: mainDestinationValue || "",
            category: form.category,
          });
        } catch (err) {
          console.error("Erro ao gerar checklist inicial:", err);
        }
      }

      return {
        id: data.id,
        keepOpen: Boolean(opts?.keepOpen),
        wasPast: currentMode === "past",
        generatedChecklist,
        shouldNotify: currentMode === "planned" || notifyFamilyOnPast,
      };
    },
    onSuccess: async ({ id, keepOpen, wasPast, generatedChecklist, shouldNotify }) => {
      qc.invalidateQueries({ queryKey: ["trips"] });

      if (shouldNotify) {
        // Dispara webhook se a família tiver webhook configurado
        try {
          const { data: sessionData } = await supabase.auth.getSession();
          const token = sessionData.session?.access_token;
          const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
          const webhookRes = await dispatchWebhook({ data: { tripId: id, event: "trip_created" }, headers });
          console.log("[Webhook trip_created] Resposta:", webhookRes);
        } catch (err) {
          console.warn("Aviso ao disparar webhook de nova viagem:", err);
        }
      }

      if (keepOpen) {
        resetForm("past");
        toast.success("Viagem realizada registrada! Pode cadastrar a próxima.");
        return;
      }

      resetForm("choose");
      setOpen(false);
      toast.success(
        generatedChecklist
          ? "Viagem criada com checklist e malas!"
          : wasPast
            ? "Viagem realizada registrada!"
            : "Viagem criada!",
      );
      navigate({ to: "/viagens/$id", params: { id } });
    },
    onError: (e) => toast.error(e.message),
  });

  const coverSection = (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor="trip-cover">Foto de capa (opcional)</Label>
        {coverSearchQuery.length >= 3 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={coversLoading}
            onClick={() => void fetchCoverSuggestions(coverSearchQuery)}
            className="h-7 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
          >
            {coversLoading ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <RefreshCw className="size-3.5" />
            )}
            Buscar capas
          </Button>
        )}
      </div>

      {coversLoading && coverSuggestions.length === 0 ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {Array.from({ length: 4 }).map((_, idx) => (
            <Skeleton key={idx} className="h-20 w-full rounded-xl" />
          ))}
        </div>
      ) : coverSuggestions.length > 0 ? (
        <div className="space-y-1.5">
          <p className="text-[11px] text-muted-foreground">
            Capas sugeridas automaticamente (selecione uma ou envie sua própria foto abaixo):
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {coverSuggestions.map((item) => {
              const selected = selectedCoverUrl === item.thumbUrl;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (selected) {
                      setSelectedCoverUrl(null);
                    } else {
                      setSelectedCoverUrl(item.thumbUrl);
                      setCoverFile(null);
                    }
                  }}
                  title={item.title}
                  className={`group relative h-20 overflow-hidden rounded-xl border text-left transition ${
                    selected
                      ? "border-primary ring-2 ring-primary ring-offset-1"
                      : "border-border/70 hover:border-primary/50"
                  }`}
                >
                  <img
                    src={item.thumbUrl}
                    alt={item.title}
                    loading="lazy"
                    className="h-full w-full object-cover transition group-hover:scale-105"
                  />
                  {selected && (
                    <span className="absolute right-1.5 top-1.5 inline-flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground shadow">
                      <Check className="size-3" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      <Input
        id="trip-cover"
        type="file"
        accept="image/*"
        onChange={(e) => {
          const f = e.target.files?.[0] ?? null;
          setCoverFile(f);
          if (f) setSelectedCoverUrl(null);
        }}
      />
    </div>
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen) resetForm("choose");
      }}
    >
      <DialogTrigger asChild>
        <Button variant="hero" size="lg">
          <Plus /> Nova viagem
        </Button>
      </DialogTrigger>
      <DialogContent className="w-[calc(100vw-1.5rem)] sm:max-w-lg max-h-[88dvh] overflow-y-auto overflow-x-hidden p-4 sm:p-6">
        <DialogHeader className="space-y-1.5">
          {mode !== "choose" && (
            <button
              type="button"
              onClick={() => setMode("choose")}
              className="inline-flex w-fit items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground transition"
            >
              <ArrowLeft className="size-3.5" />
              Trocar tipo de registro
            </button>
          )}
          <DialogTitle className="font-display text-xl sm:text-2xl">
            {mode === "choose"
              ? "Nova viagem"
              : mode === "past"
                ? "Registrar viagem já realizada"
                : "Programar nova viagem"}
          </DialogTitle>
        </DialogHeader>

        {mode === "choose" ? (
          <div className="space-y-3 pt-1">
            <p className="text-sm text-muted-foreground">
              Escolha se você quer planejar uma próxima viagem ou apenas registrar uma viagem que já aconteceu.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setAutoChecklist(true);
                  setMode("planned");
                }}
                className="group flex flex-col items-start gap-2.5 rounded-2xl border border-border/80 bg-card p-4 text-left transition hover:border-primary hover:bg-primary/5"
              >
                <span className="inline-flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary transition group-hover:scale-105">
                  <Plane className="size-5" />
                </span>
                <div className="space-y-1">
                  <div className="font-semibold text-base text-foreground">Programar nova viagem</div>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Monte roteiro, previsão do tempo, orçamento, checklist de malas e avise a família no WhatsApp.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setAutoChecklist(false);
                  setMode("past");
                }}
                className="group flex flex-col items-start gap-2.5 rounded-2xl border border-border/80 bg-card p-4 text-left transition hover:border-primary hover:bg-primary/5"
              >
                <span className="inline-flex size-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 transition group-hover:scale-105">
                  <Camera className="size-5" />
                </span>
                <div className="space-y-1">
                  <div className="font-semibold text-base text-foreground">Viagem já realizada</div>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Registro rápido com local, ida e volta para guardar memórias no histórico e no Meu Mundo.
                  </p>
                </div>
              </button>
            </div>
          </div>
        ) : mode === "past" ? (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              create.mutate({ keepOpen: false });
            }}
          >
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="past-destination">Local da viagem</Label>
                {flag && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground animate-in fade-in">
                    <InlineFlagIcon flag={flag} />
                    <span className="font-medium text-foreground">{flag.label}</span>
                  </span>
                )}
              </div>
              <Input
                id="past-destination"
                required
                autoFocus
                placeholder="Ex.: Gramado, RS ou Paris, França"
                value={destinations[0]?.name ?? ""}
                onChange={(e) => {
                  const val = e.target.value;
                  setDestinations((prev) => {
                    const [first, ...rest] = prev;
                    return [{ ...(first || createEmptyDestination()), name: val }, ...rest];
                  });
                  if (!titleTouched) {
                    setForm((prev) => ({ ...prev, title: val }));
                  }
                }}
              />
              <LocationFlagBadge
                flag={flag}
                loading={flagLoading}
                titleValue={form.title}
                hasDestination={Boolean(combinedDestinations)}
                onApplyEmoji={(emoji) => {
                  if (!form.title.includes(emoji)) {
                    setForm((prev) => ({
                      ...prev,
                      title: `${emoji} ${prev.title}`.trim(),
                    }));
                  }
                }}
                onApplyDestination={(dest) => {
                  setDestinations((prev) => {
                    const [first, ...rest] = prev;
                    if (!first) return [{ ...createEmptyDestination(form.start_date), name: dest }];
                    return [{ ...first, name: dest }, ...rest];
                  });
                }}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="past-title">Nome da viagem</Label>
              <Input
                id="past-title"
                required
                placeholder="Ex.: Férias em Gramado 2022"
                value={form.title}
                onChange={(e) => {
                  const val = e.target.value;
                  setTitleTouched(val.trim().length > 0);
                  setForm((prev) => ({ ...prev, title: val }));
                }}
              />
              <p className="text-[11px] text-muted-foreground">
                Preenchido automaticamente com o local — edite se quiser dar um título especial.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="past-start-date">Ida</Label>
                <Input
                  id="past-start-date"
                  type="date"
                  required
                  max={todayIso}
                  value={form.start_date}
                  onChange={set("start_date")}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="past-end-date">Volta</Label>
                <Input
                  id="past-end-date"
                  type="date"
                  required
                  max={todayIso}
                  value={form.end_date}
                  onChange={set("end_date")}
                />
              </div>
            </div>

            <div className="rounded-2xl border border-border/70 bg-secondary/20">
              <button
                type="button"
                onClick={() => setShowPastExtras((v) => !v)}
                className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-sm font-medium text-foreground"
              >
                <span>Adicionar mais detalhes (opcional)</span>
                {showPastExtras ? (
                  <ChevronUp className="size-4 text-muted-foreground" />
                ) : (
                  <ChevronDown className="size-4 text-muted-foreground" />
                )}
              </button>

              {showPastExtras && (
                <div className="space-y-4 border-t border-border/60 p-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
                    <div className="space-y-1.5">
                      <Label>Tipo</Label>
                      <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {Object.entries(CATEGORIES).map(([k, v]) => (
                            <SelectItem key={k} value={k}>
                              {v}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="past-budget">Quanto gastou (R$)</Label>
                      <Input
                        id="past-budget"
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="0,00"
                        value={form.budget}
                        onChange={set("budget")}
                      />
                    </div>
                  </div>

                  {coverSection}

                  <div className="space-y-1.5">
                    <Label htmlFor="past-photos-url">Álbum do Google Fotos (opcional)</Label>
                    <Input
                      id="past-photos-url"
                      type="url"
                      placeholder="https://photos.app.goo.gl/..."
                      value={form.photos_url}
                      onChange={set("photos_url")}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="past-desc">Observações / Memórias</Label>
                    <Textarea
                      id="past-desc"
                      rows={2}
                      placeholder="Algo marcante dessa viagem..."
                      value={form.description}
                      onChange={set("description")}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-background/60 px-3 py-2.5">
                    <Label htmlFor="past-notify" className="text-xs font-medium cursor-pointer">
                      Avisar família no WhatsApp sobre este registro
                    </Label>
                    <Switch
                      id="past-notify"
                      checked={notifyFamilyOnPast}
                      onCheckedChange={setNotifyFamilyOnPast}
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <Button type="submit" className="flex-1 rounded-full" disabled={create.isPending}>
                {create.isPending ? "Salvando…" : "Salvar viagem"}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="flex-1 rounded-full"
                disabled={create.isPending || !form.title.trim() || !form.start_date || !form.end_date}
                onClick={() => create.mutate({ keepOpen: true })}
              >
                Salvar e registrar outra
              </Button>
            </div>
          </form>
        ) : (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate({ keepOpen: false });
          }}
        >
          {/* Nome da viagem com detecção dinâmica de bandeira (cidade BR ou país/cidade exterior) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="trip-title">Nome da viagem</Label>
              {flag && (
                <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground animate-in fade-in">
                  <InlineFlagIcon flag={flag} />
                  <span className="font-medium text-foreground">{flag.label}</span>
                </span>
              )}
            </div>

            <div className="relative flex items-center">
              <Input
                id="trip-title"
                required
                placeholder="Ex.: Férias em Floripa, Paris, Santiago ou Chile"
                value={form.title}
                onChange={set("title")}
                className={flag ? "pr-14" : ""}
                autoFocus
              />
              {flag && (
                <div className="absolute right-3 flex items-center gap-1 pointer-events-none">
                  <InlineFlagIcon flag={flag} />
                </div>
              )}
            </div>

            {/* Painel/Badge informativo da bandeira encontrada */}
            <LocationFlagBadge
              flag={flag}
              loading={flagLoading}
              titleValue={form.title}
              hasDestination={Boolean(combinedDestinations)}
              onApplyEmoji={(emoji) => {
                if (!form.title.includes(emoji)) {
                  setForm((prev) => ({
                    ...prev,
                    title: `${emoji} ${prev.title}`.trim(),
                  }));
                }
              }}
              onApplyDestination={(dest) => {
                setDestinations((prev) => {
                  const [first, ...rest] = prev;
                  if (!first) return [{ ...createEmptyDestination(form.start_date), name: dest }];
                  return [{ ...first, name: dest }, ...rest];
                });
              }}
            />
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <Label>Destinos e permanência</Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addDestinationRow}
                className="h-7 gap-1 rounded-full px-2.5 text-xs"
              >
                <Plus className="size-3.5" />
                Adicionar destino
              </Button>
            </div>

            <div className="space-y-2.5">
              {destinations.map((dest, idx) => (
                <div
                  key={dest.id}
                  className="rounded-xl border border-border/70 bg-secondary/25 p-3 space-y-2"
                >
                  <div className="flex items-center gap-2">
                    <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
                      {idx + 1}
                    </span>
                    <Input
                      placeholder={
                        idx === 0
                          ? "Ex.: Paris, França ou Florianópolis, SC"
                          : "Ex.: Roma, Itália ou Gramado, RS"
                      }
                      value={dest.name}
                      onChange={(e) => updateDestination(dest.id, { name: e.target.value })}
                      className="h-9"
                    />
                    {destinations.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => removeDestinationRow(dest.id)}
                        aria-label={`Remover destino ${idx + 1}`}
                        className="size-8 shrink-0 text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div className="space-y-1">
                      <Label className="text-[11px] text-muted-foreground">Permanência (dias)</Label>
                      <Input
                        type="number"
                        min="1"
                        placeholder="Ex.: 4"
                        value={dest.days}
                        onChange={(e) => updateDestination(dest.id, { days: e.target.value })}
                        className="h-8 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px] text-muted-foreground">Chegada</Label>
                      <Input
                        type="date"
                        value={dest.start_date}
                        onChange={(e) => updateDestination(dest.id, { start_date: e.target.value })}
                        className="h-8 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px] text-muted-foreground">Saída</Label>
                      <Input
                        type="date"
                        value={dest.end_date}
                        onChange={(e) => updateDestination(dest.id, { end_date: e.target.value })}
                        className="h-8 text-xs"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="trip-start-date">Ida</Label>
              <Input id="trip-start-date" type="date" required value={form.start_date} onChange={set("start_date")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="trip-end-date">Volta</Label>
              <Input id="trip-end-date" type="date" required value={form.end_date} onChange={set("end_date")} />
            </div>
          </div>

          <TripWeatherPreview
            destination={firstDestination || form.title}
            startDate={form.start_date}
            endDate={form.end_date}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
            <div className="space-y-1.5">
              <Label>Tipo</Label>
              <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(CATEGORIES).map(([k, v]) => (
                    <SelectItem key={k} value={k}>
                      {v}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="trip-budget">Orçamento (R$)</Label>
              <Input
                id="trip-budget"
                type="number"
                min="0"
                step="0.01"
                placeholder="0,00"
                value={form.budget}
                onChange={set("budget")}
              />
            </div>
          </div>

          {coverSection}

          <div className="space-y-1.5">
            <Label htmlFor="trip-photos-url">Álbum do Google Fotos (opcional)</Label>
            <Input
              id="trip-photos-url"
              type="url"
              placeholder="https://photos.app.goo.gl/..."
              value={form.photos_url}
              onChange={set("photos_url")}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="trip-desc">Observações</Label>
            <Textarea id="trip-desc" rows={2} value={form.description} onChange={set("description")} />
          </div>

          {/* Opção Inteligente: Criar Checklist de Viagem e Malas Automaticamente */}
          <div className="rounded-2xl border border-primary/25 bg-primary/5 p-3.5 shadow-xs transition-colors">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <Label
                  htmlFor="auto-checklist"
                  className="text-sm font-semibold flex items-center gap-1.5 cursor-pointer text-foreground"
                >
                  <Sparkles className="size-4 text-primary shrink-0" />
                  Criar checklist de viagem e malas automaticamente
                </Label>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Gera o checklist completo em 8 categorias (documentos, saúde, mala, casa, eletrônicos) com sugestões inteligentes para o destino.
                </p>
              </div>
              <Switch
                id="auto-checklist"
                checked={autoChecklist}
                onCheckedChange={setAutoChecklist}
              />
            </div>
          </div>

          <Button type="submit" className="w-full rounded-full" disabled={create.isPending}>
            {create.isPending ? "Criando…" : "Criar viagem"}
          </Button>
        </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
