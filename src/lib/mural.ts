import { z } from "zod";

export const MURAL_ALLOWED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
] as const;

export const MURAL_MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export type MuralLayoutStyle =
  | "masonry-asymmetric"
  | "masonry-balanced"
  | "editorial"
  | "polaroid-scrapbook"
  | "cinema-kenburns"
  | "bento-showcase";

export const MURAL_LAYOUT_OPTIONS: Array<{
  value: MuralLayoutStyle;
  label: string;
  description: string;
}> = [
  {
    value: "masonry-asymmetric",
    label: "Masonry Assimétrico",
    description: "Colunas desalinhadas em alturas variadas",
  },
  {
    value: "bento-showcase",
    label: "Bento Grid (Apple-style)",
    description: "Grade moderna com foto protagonista e mosaico",
  },
  {
    value: "polaroid-scrapbook",
    label: "Álbum Polaroid",
    description: "Fotos com moldura clássica e inclinação orgânica",
  },
  {
    value: "cinema-kenburns",
    label: "Cinema Ken Burns",
    description: "Tela cheia com zoom cinematográfico e miniaturas",
  },
  {
    value: "editorial",
    label: "Álbum Editorial",
    description: "Destaque vertical amplo com galeria lateral",
  },
  {
    value: "masonry-balanced",
    label: "Masonry Equilibrado",
    description: "Grade simétrica limpa em proporção uniforme",
  },
];

export interface MuralSettings {
  enabled: boolean;
  layout: MuralLayoutStyle;
  imagesPerView: number;
  rotationInterval: number; // seconds
  transitionDuration: number; // milliseconds
  randomOrder: boolean;
  fallbackImage: string;
  includedTripIds: string[];
}

export interface MuralImageItem {
  id: string;
  title: string;
  description: string;
  storagePath: string;
  originalFilename: string;
  mimeType: string;
  fileSize: number;
  width: number;
  height: number;
  tripId: string | null;
  enabled: boolean;
  favorite: boolean;
  priority: number;
  createdAt: string;
}

export interface MuralConfig {
  settings: MuralSettings;
  images: MuralImageItem[];
  updatedAt: string;
}

export interface PublicMuralImage {
  id: string;
  title: string;
  description: string;
  url: string;
  width: number;
  height: number;
  tripId: string | null;
  tripLabel: string | null;
  favorite: boolean;
  priority: number;
}

export interface PublicMuralPayload {
  enabled: boolean;
  layout: MuralLayoutStyle;
  imagesPerView: number;
  rotationInterval: number;
  transitionDuration: number;
  randomOrder: boolean;
  fallbackImageUrl: string | null;
  images: PublicMuralImage[];
}

export const DEFAULT_MURAL_SETTINGS: MuralSettings = {
  enabled: false,
  layout: "masonry-asymmetric",
  imagesPerView: 7,
  rotationInterval: 8,
  transitionDuration: 800,
  randomOrder: true,
  fallbackImage: "",
  includedTripIds: [],
};

export const MuralSettingsSchema = z.object({
  enabled: z.boolean().default(false),
  layout: z
    .enum([
      "masonry-asymmetric",
      "masonry-balanced",
      "editorial",
      "polaroid-scrapbook",
      "cinema-kenburns",
      "bento-showcase",
    ])
    .default("masonry-asymmetric"),
  imagesPerView: z.number().int().min(4).max(12).default(7),
  rotationInterval: z.number().int().min(4).max(60).default(8),
  transitionDuration: z.number().int().min(200).max(2500).default(800),
  randomOrder: z.boolean().default(true),
  fallbackImage: z.string().max(500).default(""),
  includedTripIds: z.array(z.string()).default([]),
});

export const MuralImageItemSchema = z.object({
  id: z.string().min(1),
  title: z.string().max(120).default(""),
  description: z.string().max(300).default(""),
  storagePath: z.string().min(1).max(500),
  originalFilename: z.string().max(255).default(""),
  mimeType: z.string().max(100).default("image/jpeg"),
  fileSize: z.number().int().min(0).default(0),
  width: z.number().int().min(0).default(1200),
  height: z.number().int().min(0).default(900),
  tripId: z.string().nullable().default(null),
  enabled: z.boolean().default(true),
  favorite: z.boolean().default(false),
  priority: z.number().int().min(1).max(10).default(5),
  createdAt: z.string().default(() => new Date().toISOString()),
});

export const MuralConfigSchema = z.object({
  settings: MuralSettingsSchema.default(DEFAULT_MURAL_SETTINGS),
  images: z.array(MuralImageItemSchema).default([]),
  updatedAt: z.string().default(() => new Date().toISOString()),
});

/**
 * Normaliza a configuração bruta armazenada em notification_settings.mural.
 */
export function normalizeMuralConfig(raw: unknown): MuralConfig {
  if (!raw || typeof raw !== "object") {
    return {
      settings: { ...DEFAULT_MURAL_SETTINGS },
      images: [],
      updatedAt: new Date(0).toISOString(),
    };
  }
  const parsed = MuralConfigSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      settings: { ...DEFAULT_MURAL_SETTINGS },
      images: [],
      updatedAt: new Date(0).toISOString(),
    };
  }
  return parsed.data;
}

/**
 * Valida formato e tamanho de um arquivo de imagem antes do upload ao mural.
 */
export function validateMuralImageFile(file: { type: string; size: number; name?: string }): string | null {
  const mime = file.type.toLowerCase();
  if (!MURAL_ALLOWED_MIME_TYPES.includes(mime as (typeof MURAL_ALLOWED_MIME_TYPES)[number])) {
    return "Formato inválido. Use apenas JPG, PNG, WebP ou AVIF.";
  }
  if (file.size <= 0) {
    return "O arquivo selecionado está vazio.";
  }
  if (file.size > MURAL_MAX_FILE_SIZE_BYTES) {
    return "A imagem excede o limite máximo de 10 MB.";
  }
  return null;
}

export function extensionFromMime(mime: string): string {
  switch (mime.toLowerCase()) {
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    case "image/avif":
      return "avif";
    default:
      return "jpg";
  }
}

/**
 * Seleciona o próximo lote de imagens do mural evitando repetições seguidas
 * e respeitando favoritas, prioridade e ordem aleatória.
 */
export function selectMuralBatch<T extends { id: string; favorite: boolean; priority: number }>(
  pool: T[],
  count: number,
  options: {
    randomOrder: boolean;
    recentIds?: string[];
    rng?: () => number;
  },
): T[] {
  if (pool.length === 0 || count <= 0) return [];
  const targetCount = Math.min(count, pool.length);
  const recentSet = new Set(options.recentIds ?? []);
  const rng = options.rng ?? Math.random;

  // Prioriza imagens que não apareceram no lote anterior quando há pool suficiente
  const fresh = pool.filter((item) => !recentSet.has(item.id));
  const candidates = fresh.length >= targetCount ? fresh : [...fresh, ...pool.filter((item) => recentSet.has(item.id))];

  if (!options.randomOrder) {
    return [...candidates]
      .sort((a, b) => {
        if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
        return b.priority - a.priority;
      })
      .slice(0, targetCount);
  }

  // Ordenação ponderada aleatória: prioridade + bônus para favoritas
  const scored = candidates.map((item) => {
    const weight = item.priority + (item.favorite ? 4 : 0);
    const jitter = rng() * 6;
    const freshBonus = recentSet.has(item.id) ? 0 : 12;
    return { item, score: weight + jitter + freshBonus };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, targetCount).map((entry) => entry.item);
}

export type MuralSortKey = "priority" | "favorites" | "newest";

export function filterAndSortMuralImages(
  images: MuralImageItem[],
  filters: {
    tripId?: string | "all" | "none";
    query?: string;
    sortBy?: MuralSortKey;
  },
): MuralImageItem[] {
  const q = (filters.query ?? "").trim().toLowerCase();
  const filtered = images.filter((img) => {
    if (filters.tripId === "none" && img.tripId !== null) return false;
    if (filters.tripId && filters.tripId !== "all" && filters.tripId !== "none" && img.tripId !== filters.tripId) {
      return false;
    }
    if (q) {
      const hay = `${img.title} ${img.description} ${img.originalFilename}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sortBy = filters.sortBy ?? "priority";
  return [...filtered].sort((a, b) => {
    if (sortBy === "favorites") {
      if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
      return b.priority - a.priority;
    }
    if (sortBy === "newest") {
      return b.createdAt.localeCompare(a.createdAt);
    }
    if (b.priority !== a.priority) return b.priority - a.priority;
    if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
    return b.createdAt.localeCompare(a.createdAt);
  });
}

const GOOGLE_PHOTOS_HOSTS = new Set(["photos.app.goo.gl", "photos.google.com"]);

/**
 * Valida se uma URL pertence exclusivamente ao Google Photos (proteção SSRF).
 */
export function isAllowedGooglePhotosUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === "https:" && GOOGLE_PHOTOS_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export interface GooglePhotoCandidate {
  id: string;
  thumbUrl: string;
  downloadUrl: string;
}

/**
 * Extrai URLs de fotografias (lh3.googleusercontent.com/pw/...) do HTML público
 * de um álbum compartilhado do Google Photos.
 */
export function extractGooglePhotosUrlsFromHtml(html: string, limit = 40): GooglePhotoCandidate[] {
  const matches = html.match(/https:\/\/lh3\.googleusercontent\.com\/pw\/[A-Za-z0-9_-]{20,}/g) ?? [];
  const seen = new Set<string>();
  const results: GooglePhotoCandidate[] = [];

  for (const base of matches) {
    if (seen.has(base)) continue;
    seen.add(base);
    results.push({
      id: `gp-${results.length + 1}`,
      thumbUrl: `${base}=w400-h300-c`,
      downloadUrl: `${base}=w1600-h1200-no`,
    });
    if (results.length >= limit) break;
  }

  return results;
}
