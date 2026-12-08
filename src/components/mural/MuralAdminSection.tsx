import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  CheckSquare,
  Eye,
  EyeOff,
  ImagePlus,
  Loader2,
  Save,
  Search,
  Sparkles,
  Star,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  importGooglePhotosToMural,
  previewGooglePhotosAlbum,
  saveAdminMuralConfig,
} from "@/lib/mural.functions";
import {
  extensionFromMime,
  filterAndSortMuralImages,
  normalizeMuralConfig,
  validateMuralImageFile,
  type GooglePhotoCandidate,
  type MuralConfig,
  type MuralImageItem,
  type MuralLayoutStyle,
  type MuralSortKey,
  type PublicMuralPayload,
} from "@/lib/mural";
import { MuralGallery } from "@/components/mural/MuralGallery";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import heroFallback from "@/assets/hero-family-travel.jpg";

interface MuralAdminSectionProps {
  familyId: string;
  rawNotificationSettings: Record<string, unknown> | null;
}

async function readImageDimensions(file: File): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      const dims = { width: img.naturalWidth || 1200, height: img.naturalHeight || 900 };
      URL.revokeObjectURL(url);
      resolve(dims);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({ width: 1200, height: 900 });
    };
    img.src = url;
  });
}

export function MuralAdminSection({ familyId, rawNotificationSettings }: MuralAdminSectionProps) {
  const qc = useQueryClient();
  const { data: trips = [] } = useQuery({
    queryKey: ["mural-trips", familyId],
    queryFn: async () => {
      const { data } = await supabase
        .from("trips")
        .select("id, title, main_destination, photos_url")
        .order("start_date", { ascending: true });
      return data ?? [];
    },
  });
  const saveConfigFn = useServerFn(saveAdminMuralConfig);
  const previewGooglePhotosFn = useServerFn(previewGooglePhotosAlbum);
  const importGooglePhotosFn = useServerFn(importGooglePhotosToMural);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const initialConfig = useMemo(
    () => normalizeMuralConfig(rawNotificationSettings?.["mural"]),
    [rawNotificationSettings],
  );

  const [config, setConfig] = useState<MuralConfig>(initialConfig);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  // Filtros e seleção múltipla
  const [filterTripId, setFilterTripId] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<MuralSortKey>("priority");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [uploadTripId, setUploadTripId] = useState<string>("none");

  // Importador do Google Photos
  const [googleUrl, setGoogleUrl] = useState("");
  const [googleTripId, setGoogleTripId] = useState<string>("none");
  const [loadingGoogle, setLoadingGoogle] = useState(false);
  const [importingGoogle, setImportingGoogle] = useState(false);
  const [googleCandidates, setGoogleCandidates] = useState<GooglePhotoCandidate[]>([]);
  const [selectedGoogleIds, setSelectedGoogleIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    setConfig(initialConfig);
  }, [initialConfig]);

  // Carrega URLs assinadas para miniaturas e prévia
  const storagePaths = useMemo(() => {
    const paths = config.images.map((img) => img.storagePath);
    if (
      config.settings.fallbackImage &&
      !config.settings.fallbackImage.startsWith("http") &&
      !config.settings.fallbackImage.startsWith("/")
    ) {
      paths.push(config.settings.fallbackImage);
    }
    return paths;
  }, [config.images, config.settings.fallbackImage]);

  const { data: signedUrlMap = {} } = useQuery({
    queryKey: ["mural-admin-urls", familyId, storagePaths],
    enabled: storagePaths.length > 0,
    staleTime: 1000 * 60 * 40,
    queryFn: async () => {
      const { data, error } = await supabase.storage
        .from("documents")
        .createSignedUrls(storagePaths, 60 * 60);
      if (error || !data) return {};
      const map: Record<string, string> = {};
      for (const item of data) {
        if (item.path && item.signedUrl) {
          map[item.path] = item.signedUrl;
        }
      }
      return map;
    },
  });

  const tripNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of trips) {
      map.set(t.id, t.main_destination || t.title);
    }
    return map;
  }, [trips]);

  const visibleImages = useMemo(
    () =>
      filterAndSortMuralImages(config.images, {
        tripId: filterTripId,
        query: searchQuery,
        sortBy,
      }),
    [config.images, filterTripId, searchQuery, sortBy],
  );

  const previewPayload: PublicMuralPayload = useMemo(() => {
    const includedSet = new Set(config.settings.includedTripIds);
    const eligible = config.images.filter((img) => {
      if (!img.enabled) return false;
      if (includedSet.size > 0 && (!img.tripId || !includedSet.has(img.tripId))) return false;
      return Boolean(signedUrlMap[img.storagePath]);
    });

    return {
      enabled: config.settings.enabled,
      layout: config.settings.layout,
      imagesPerView: config.settings.imagesPerView,
      rotationInterval: config.settings.rotationInterval,
      transitionDuration: config.settings.transitionDuration,
      randomOrder: config.settings.randomOrder,
      fallbackImageUrl:
        signedUrlMap[config.settings.fallbackImage] || config.settings.fallbackImage || null,
      images: eligible.map((img) => ({
        id: img.id,
        title: img.title,
        description: img.description,
        url: signedUrlMap[img.storagePath] || "",
        width: img.width,
        height: img.height,
        tripId: img.tripId,
        tripLabel: img.tripId ? (tripNameMap.get(img.tripId) ?? null) : null,
        favorite: img.favorite,
        priority: img.priority,
      })),
    };
  }, [config, signedUrlMap, tripNameMap]);

  async function persistConfig(nextConfig: MuralConfig, successMsg?: string) {
    setSaving(true);
    try {
      const saved = await saveConfigFn({ data: { familyId, config: nextConfig } });
      setConfig(saved);
      await qc.invalidateQueries({ queryKey: ["family"] });
      await qc.invalidateQueries({ queryKey: ["public-mural"] });
      if (successMsg) toast.success(successMsg);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar mural.");
    } finally {
      setSaving(false);
    }
  }

  async function handleUploadFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setUploading(true);
    const added: MuralImageItem[] = [];
    const errors: string[] = [];

    try {
      for (const file of Array.from(files)) {
        const validationError = validateMuralImageFile(file);
        if (validationError) {
          errors.push(`${file.name}: ${validationError}`);
          continue;
        }

        const id = crypto.randomUUID();
        const ext = extensionFromMime(file.type);
        const storagePath = `${familyId}/mural/${id}.${ext}`;
        const dims = await readImageDimensions(file);

        const { error: uploadErr } = await supabase.storage
          .from("documents")
          .upload(storagePath, file, {
            contentType: file.type,
            upsert: false,
          });

        if (uploadErr) {
          errors.push(`${file.name}: ${uploadErr.message}`);
          continue;
        }

        const baseTitle = file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").slice(0, 80);
        added.push({
          id,
          title: baseTitle,
          description: "",
          storagePath,
          originalFilename: file.name,
          mimeType: file.type,
          fileSize: file.size,
          width: dims.width,
          height: dims.height,
          tripId: uploadTripId === "none" ? null : uploadTripId,
          enabled: true,
          favorite: false,
          priority: 5,
          createdAt: new Date().toISOString(),
        });
      }

      if (added.length > 0) {
        const nextConfig: MuralConfig = {
          ...config,
          images: [...added, ...config.images],
          updatedAt: new Date().toISOString(),
        };
        await persistConfig(
          nextConfig,
          `${added.length} ${added.length === 1 ? "foto adicionada" : "fotos adicionadas"} ao mural!`,
        );
      }

      if (errors.length > 0) {
        toast.error(errors[0]);
      }
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function updateImage(id: string, patch: Partial<MuralImageItem>) {
    setConfig((prev) => ({
      ...prev,
      images: prev.images.map((img) => (img.id === id ? { ...img, ...patch } : img)),
    }));
  }

  async function deleteImages(ids: string[]) {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const pathsToRemove = config.images
      .filter((img) => idSet.has(img.id))
      .map((img) => img.storagePath);

    if (pathsToRemove.length > 0) {
      await supabase.storage.from("documents").remove(pathsToRemove);
    }

    const nextConfig: MuralConfig = {
      ...config,
      images: config.images.filter((img) => !idSet.has(img.id)),
      updatedAt: new Date().toISOString(),
    };
    setSelectedIds(new Set());
    await persistConfig(
      nextConfig,
      `${ids.length} ${ids.length === 1 ? "foto removida" : "fotos removidas"}.`,
    );
  }

  function toggleTripIncluded(tripId: string) {
    setConfig((prev) => {
      const exists = prev.settings.includedTripIds.includes(tripId);
      const nextTrips = exists
        ? prev.settings.includedTripIds.filter((id) => id !== tripId)
        : [...prev.settings.includedTripIds, tripId];
      return {
        ...prev,
        settings: { ...prev.settings, includedTripIds: nextTrips },
      };
    });
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function batchSetEnabled(enabled: boolean) {
    if (selectedIds.size === 0) return;
    setConfig((prev) => ({
      ...prev,
      images: prev.images.map((img) => (selectedIds.has(img.id) ? { ...img, enabled } : img)),
    }));
    toast.success(
      `${selectedIds.size} fotos marcadas como ${enabled ? "ativas" : "inativas"}. Clique em Salvar para confirmar.`,
    );
  }

  const tripsWithPhotos = useMemo(() => trips.filter((t) => Boolean(t.photos_url)), [trips]);

  async function handleFetchGooglePhotos() {
    if (!googleUrl.trim()) {
      toast.error("Cole um link do Google Photos ou selecione uma viagem com álbum.");
      return;
    }
    setLoadingGoogle(true);
    setGoogleCandidates([]);
    setSelectedGoogleIds(new Set());
    try {
      const list = await previewGooglePhotosFn({ data: { shareUrl: googleUrl.trim() } });
      setGoogleCandidates(list);
      setSelectedGoogleIds(new Set(list.slice(0, 8).map((c) => c.id)));
      toast.success(`${list.length} fotos encontradas no álbum!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao buscar álbum do Google Photos.");
    } finally {
      setLoadingGoogle(false);
    }
  }

  async function handleImportGoogleSelected() {
    const chosen = googleCandidates.filter((c) => selectedGoogleIds.has(c.id));
    if (chosen.length === 0) return;
    setImportingGoogle(true);
    try {
      const result = await importGooglePhotosFn({
        data: {
          familyId,
          tripId: googleTripId === "none" ? null : googleTripId,
          items: chosen.map((c) => ({ downloadUrl: c.downloadUrl })),
        },
      });
      setConfig(result.config);
      setGoogleCandidates([]);
      setSelectedGoogleIds(new Set());
      await qc.invalidateQueries({ queryKey: ["family"] });
      await qc.invalidateQueries({ queryKey: ["public-mural"] });
      toast.success(`${result.importedCount} foto(s) importada(s) para o mural!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao importar fotos.");
    } finally {
      setImportingGoogle(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Configurações gerais do mural */}
      <Card className="rounded-3xl border-border/70 shadow-soft">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Sparkles className="size-5 text-accent" />
              Mural Dinâmico da Tela de Login
            </CardTitle>
            <CardDescription>
              Exiba um mosaico vivo com fotografias reais das viagens da família na tela de entrada.
            </CardDescription>
          </div>
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-xl"
              onClick={() => setShowPreview((v) => !v)}
            >
              {showPreview ? <EyeOff className="mr-1.5 size-4" /> : <Eye className="mr-1.5 size-4" />}
              {showPreview ? "Ocultar prévia" : "Pré-visualizar"}
            </Button>
            <Button
              type="button"
              size="sm"
              className="rounded-xl"
              disabled={saving}
              onClick={() => persistConfig(config, "Configurações do mural salvas!")}
            >
              {saving ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : <Save className="mr-1.5 size-4" />}
              Salvar mural
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-6">
          <div className="flex items-center justify-between rounded-2xl border border-border/60 bg-secondary/40 p-4">
            <div>
              <Label className="text-sm font-semibold">Ativar mural na tela de autenticação</Label>
              <p className="text-xs text-muted-foreground">
                Quando desativado ou sem fotos habilitadas, a tela usa a imagem padrão de capa.
              </p>
            </div>
            <Switch
              checked={config.settings.enabled}
              onCheckedChange={(checked) =>
                setConfig((prev) => ({ ...prev, settings: { ...prev.settings, enabled: checked } }))
              }
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <Label>Estilo visual</Label>
              <Select
                value={config.settings.layout}
                onValueChange={(value) =>
                  setConfig((prev) => ({
                    ...prev,
                    settings: { ...prev.settings, layout: value as MuralLayoutStyle },
                  }))
                }
              >
                <SelectTrigger className="rounded-xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="masonry-asymmetric">Masonry Assimétrico</SelectItem>
                  <SelectItem value="masonry-balanced">Masonry Equilibrado</SelectItem>
                  <SelectItem value="editorial">Álbum Editorial</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Fotos simultâneas ({config.settings.imagesPerView})</Label>
              <Input
                type="number"
                min={4}
                max={12}
                value={config.settings.imagesPerView}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    settings: {
                      ...prev.settings,
                      imagesPerView: Math.max(4, Math.min(12, Number(e.target.value) || 7)),
                    },
                  }))
                }
                className="rounded-xl"
              />
            </div>

            <div className="space-y-1.5">
              <Label>Renovação (segundos)</Label>
              <Input
                type="number"
                min={4}
                max={60}
                value={config.settings.rotationInterval}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    settings: {
                      ...prev.settings,
                      rotationInterval: Math.max(4, Math.min(60, Number(e.target.value) || 8)),
                    },
                  }))
                }
                className="rounded-xl"
              />
            </div>

            <div className="space-y-1.5">
              <Label>Transição (ms)</Label>
              <Input
                type="number"
                min={200}
                max={2500}
                step={100}
                value={config.settings.transitionDuration}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    settings: {
                      ...prev.settings,
                      transitionDuration: Math.max(200, Math.min(2500, Number(e.target.value) || 800)),
                    },
                  }))
                }
                className="rounded-xl"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex items-center justify-between rounded-2xl border border-border/60 p-3.5">
              <div>
                <Label className="text-sm font-medium">Seleção aleatória</Label>
                <p className="text-xs text-muted-foreground">
                  Alterna as fotos evitando repetições seguidas e priorizando favoritas.
                </p>
              </div>
              <Switch
                checked={config.settings.randomOrder}
                onCheckedChange={(checked) =>
                  setConfig((prev) => ({
                    ...prev,
                    settings: { ...prev.settings, randomOrder: checked },
                  }))
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label>Imagem de fallback (URL opcional)</Label>
              <Input
                placeholder="Deixe vazio para usar a imagem padrão do Maluki"
                value={config.settings.fallbackImage}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    settings: { ...prev.settings, fallbackImage: e.target.value },
                  }))
                }
                className="rounded-xl"
              />
            </div>
          </div>

          {/* Seleção de viagens participantes */}
          {trips.length > 0 && (
            <div className="space-y-2">
              <Label>Viagens participantes (deixe todas desmarcadas para incluir todas)</Label>
              <div className="flex flex-wrap gap-2">
                {trips.map((trip) => {
                  const selected = config.settings.includedTripIds.includes(trip.id);
                  return (
                    <button
                      key={trip.id}
                      type="button"
                      onClick={() => toggleTripIncluded(trip.id)}
                      className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                        selected
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-background text-muted-foreground hover:border-primary/50"
                      }`}
                    >
                      {trip.main_destination || trip.title}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Prévia ao vivo */}
          {showPreview && (
            <div className="space-y-2">
              <Label className="text-xs uppercase tracking-wider text-muted-foreground">
                Prévia da tela de login
              </Label>
              {config.images.length === 0 && (
                <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                  O mural ainda tem 0 fotos cadastradas. Enquanto estiver vazio, a prévia e a tela de login exibem a imagem padrão. Envie fotos ou importe de um álbum do Google Photos abaixo.
                </p>
              )}
              <div className="grid h-[420px] overflow-hidden rounded-2xl border border-border/70 shadow-md lg:grid-cols-2">
                <MuralGallery mural={previewPayload} fallbackSrc={heroFallback} />
                <div className="hidden flex-col items-center justify-center bg-background p-8 text-center lg:flex">
                  <span className="font-display text-2xl font-semibold text-primary">
                    Maluki<span className="text-accent">.</span>
                  </span>
                  <p className="mt-2 text-sm text-muted-foreground">
                    Área do formulário de login (prévia)
                  </p>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Upload e gerenciamento de fotos */}
      <Card className="rounded-3xl border-border/70 shadow-soft">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <ImagePlus className="size-5 text-primary" />
            Fotografias do Mural ({config.images.length})
          </CardTitle>
          <CardDescription>
            Envie múltiplas fotos (JPG, PNG, WebP ou AVIF até 10 MB), organize por viagem e defina prioridade.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          {/* Área de upload */}
          <div className="flex flex-col gap-3 rounded-2xl border border-dashed border-border bg-secondary/25 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Select value={uploadTripId} onValueChange={setUploadTripId}>
                <SelectTrigger className="w-full rounded-xl sm:w-56">
                  <SelectValue placeholder="Vincular à viagem" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sem viagem específica</SelectItem>
                  {trips.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.main_destination || t.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <span className="text-xs text-muted-foreground">
                As fotos enviadas já serão associadas à viagem escolhida.
              </span>
            </div>

            <div>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp,image/avif"
                className="hidden"
                onChange={(e) => void handleUploadFiles(e.target.files)}
              />
              <Button
                type="button"
                variant="secondary"
                className="w-full rounded-xl sm:w-auto"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
              >
                {uploading ? (
                  <Loader2 className="mr-2 size-4 animate-spin" />
                ) : (
                  <UploadCloud className="mr-2 size-4" />
                )}
                {uploading ? "Enviando..." : "Enviar fotografias"}
              </Button>
            </div>
          </div>

          {/* Importar do Google Photos */}
          <div className="space-y-3 rounded-2xl border border-border/70 bg-card/60 p-4">
            <div className="flex flex-col gap-1">
              <Label className="text-sm font-semibold">Importar de link compartilhado do Google Photos</Label>
              <p className="text-xs text-muted-foreground">
                Escolha uma viagem com álbum cadastrado ou cole um link público (photos.app.goo.gl) para importar fotos sem baixar manualmente.
              </p>
            </div>

            <div className="flex flex-col gap-2 lg:flex-row">
              {tripsWithPhotos.length > 0 && (
                <Select
                  value={googleTripId}
                  onValueChange={(tripId) => {
                    setGoogleTripId(tripId);
                    const found = tripsWithPhotos.find((t) => t.id === tripId);
                    if (found?.photos_url) setGoogleUrl(found.photos_url);
                  }}
                >
                  <SelectTrigger className="rounded-xl lg:w-60">
                    <SelectValue placeholder="Álbuns das viagens" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Selecionar viagem com álbum...</SelectItem>
                    {tripsWithPhotos.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.main_destination || t.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}

              <Input
                placeholder="https://photos.app.goo.gl/..."
                value={googleUrl}
                onChange={(e) => setGoogleUrl(e.target.value)}
                className="flex-1 rounded-xl"
              />

              <Button
                type="button"
                variant="outline"
                className="rounded-xl"
                disabled={loadingGoogle}
                onClick={() => void handleFetchGooglePhotos()}
              >
                {loadingGoogle && <Loader2 className="mr-2 size-4 animate-spin" />}
                {loadingGoogle ? "Buscando..." : "Buscar fotos"}
              </Button>
            </div>

            {googleCandidates.length > 0 && (
              <div className="space-y-3 pt-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-muted-foreground">
                    {selectedGoogleIds.size} de {googleCandidates.length} foto(s) selecionada(s) (máx. 20 por importação)
                  </span>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setSelectedGoogleIds(
                          selectedGoogleIds.size > 0
                            ? new Set()
                            : new Set(googleCandidates.slice(0, 20).map((c) => c.id)),
                        )
                      }
                    >
                      {selectedGoogleIds.size > 0 ? "Desmarcar todas" : "Selecionar até 20"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={importingGoogle || selectedGoogleIds.size === 0}
                      onClick={() => void handleImportGoogleSelected()}
                    >
                      {importingGoogle && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
                      Importar selecionadas
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-6">
                  {googleCandidates.map((cand) => {
                    const checked = selectedGoogleIds.has(cand.id);
                    return (
                      <button
                        key={cand.id}
                        type="button"
                        onClick={() => {
                          setSelectedGoogleIds((prev) => {
                            const next = new Set(prev);
                            if (next.has(cand.id)) next.delete(cand.id);
                            else if (next.size < 20) next.add(cand.id);
                            return next;
                          });
                        }}
                        className={`relative aspect-square overflow-hidden rounded-xl border-2 transition ${
                          checked ? "border-primary ring-2 ring-primary/30" : "border-transparent opacity-75 hover:opacity-100"
                        }`}
                      >
                        <img
                          src={cand.thumbUrl}
                          alt="Prévia Google Photos"
                          className="h-full w-full object-cover"
                          loading="lazy"
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Barra de filtros e ações em lote */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-1 flex-wrap gap-2">
              <div className="relative flex-1 min-w-[180px]">
                <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-muted-foreground" />
                <Input
                  placeholder="Buscar por título ou arquivo..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="rounded-xl pl-9"
                />
              </div>

              <Select value={filterTripId} onValueChange={setFilterTripId}>
                <SelectTrigger className="w-44 rounded-xl">
                  <SelectValue placeholder="Filtrar viagem" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas as viagens</SelectItem>
                  <SelectItem value="none">Sem viagem</SelectItem>
                  {trips.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.main_destination || t.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={sortBy} onValueChange={(v) => setSortBy(v as MuralSortKey)}>
                <SelectTrigger className="w-40 rounded-xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="priority">Maior prioridade</SelectItem>
                  <SelectItem value="favorites">Favoritas primeiro</SelectItem>
                  <SelectItem value="newest">Mais recentes</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {selectedIds.size > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary" className="rounded-lg">
                  <CheckSquare className="mr-1 size-3.5" />
                  {selectedIds.size} selecionada(s)
                </Badge>
                <Button type="button" size="sm" variant="outline" onClick={() => batchSetEnabled(true)}>
                  Ativar
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => batchSetEnabled(false)}>
                  Desativar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  onClick={() => void deleteImages(Array.from(selectedIds))}
                >
                  Excluir
                </Button>
              </div>
            )}
          </div>

          {/* Grade de miniaturas */}
          {visibleImages.length === 0 ? (
            <div className="rounded-2xl border border-border/60 bg-muted/20 py-10 text-center text-sm text-muted-foreground">
              Nenhuma fotografia encontrada para os filtros selecionados.
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {visibleImages.map((img) => {
                const thumbUrl = signedUrlMap[img.storagePath];
                const isSelected = selectedIds.has(img.id);
                return (
                  <div
                    key={img.id}
                    className={`overflow-hidden rounded-2xl border bg-card transition ${
                      isSelected ? "border-primary ring-2 ring-primary/20" : "border-border/70"
                    } ${!img.enabled ? "opacity-65" : ""}`}
                  >
                    <div className="relative aspect-[4/3] bg-muted">
                      {thumbUrl ? (
                        <img
                          src={thumbUrl}
                          alt={img.title || img.originalFilename}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                          Carregando miniatura...
                        </div>
                      )}

                      <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5 rounded-lg bg-black/50 p-1 backdrop-blur-sm">
                        <Checkbox
                          checked={isSelected}
                          onCheckedChange={() => toggleSelect(img.id)}
                          aria-label="Selecionar foto"
                        />
                      </div>

                      <div className="absolute right-2.5 top-2.5 flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => updateImage(img.id, { favorite: !img.favorite })}
                          title={img.favorite ? "Remover favorita" : "Marcar como favorita"}
                          className="rounded-lg bg-black/55 p-1.5 text-white backdrop-blur-sm transition hover:bg-black/75"
                        >
                          <Star
                            className={`size-4 ${img.favorite ? "fill-amber-400 text-amber-400" : "text-white"}`}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteImages([img.id])}
                          title="Excluir foto"
                          className="rounded-lg bg-black/55 p-1.5 text-white backdrop-blur-sm transition hover:bg-destructive"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2.5 p-3">
                      <Input
                        value={img.title}
                        placeholder="Legenda opcional"
                        onChange={(e) => updateImage(img.id, { title: e.target.value })}
                        className="h-8 rounded-lg text-xs"
                      />

                      <div className="flex items-center gap-2">
                        <Select
                          value={img.tripId ?? "none"}
                          onValueChange={(v) => updateImage(img.id, { tripId: v === "none" ? null : v })}
                        >
                          <SelectTrigger className="h-8 flex-1 rounded-lg text-xs">
                            <SelectValue placeholder="Viagem" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">Sem viagem</SelectItem>
                            {trips.map((t) => (
                              <SelectItem key={t.id} value={t.id}>
                                {t.destination || t.title}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>

                        <Select
                          value={String(img.priority)}
                          onValueChange={(v) => updateImage(img.id, { priority: Number(v) })}
                        >
                          <SelectTrigger className="h-8 w-20 rounded-lg text-xs" title="Prioridade">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((p) => (
                              <SelectItem key={p} value={String(p)}>
                                P{p}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[11px] text-muted-foreground">
                          {img.enabled ? "Visível no mural" : "Oculta"}
                        </span>
                        <Switch
                          checked={img.enabled}
                          onCheckedChange={(checked) => updateImage(img.id, { enabled: checked })}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
