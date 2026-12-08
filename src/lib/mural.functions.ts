import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getServiceSupabase } from "@/lib/supabase-service";
import {
  DEFAULT_MURAL_SETTINGS,
  MuralConfigSchema,
  normalizeMuralConfig,
  type MuralConfig,
  type PublicMuralImage,
  type PublicMuralPayload,
} from "@/lib/mural";
import type { Json } from "@/integrations/supabase/types";

function toPublicStorageUrl(signedUrl: string): string {
  const internalBase = (process.env["SUPABASE_URL"] || "").replace(/\/+$/, "");
  const publicBase = (
    process.env["PUBLIC_SUPABASE_URL"] ||
    process.env["SITE_URL"] ||
    ""
  ).replace(/\/+$/, "");

  if (internalBase && publicBase && internalBase !== publicBase && signedUrl.startsWith(internalBase)) {
    return `${publicBase}${signedUrl.slice(internalBase.length)}`;
  }
  return signedUrl;
}

const EMPTY_PUBLIC_MURAL: PublicMuralPayload = {
  enabled: false,
  layout: DEFAULT_MURAL_SETTINGS.layout,
  imagesPerView: DEFAULT_MURAL_SETTINGS.imagesPerView,
  rotationInterval: DEFAULT_MURAL_SETTINGS.rotationInterval,
  transitionDuration: DEFAULT_MURAL_SETTINGS.transitionDuration,
  randomOrder: DEFAULT_MURAL_SETTINGS.randomOrder,
  fallbackImageUrl: null,
  images: [],
};

/**
 * Retorna a configuração pública e URLs assinadas de curta duração das fotos habilitadas do mural.
 * Nunca lança erro para a tela de login: em caso de indisponibilidade, retorna fallback seguro.
 */
export const getPublicMural = createServerFn({ method: "GET" }).handler(
  async (): Promise<PublicMuralPayload> => {
    try {
      const supabase = getServiceSupabase();
      const { data: families, error } = await supabase
        .from("families")
        .select("id, notification_settings")
        .limit(50);

      if (error || !families?.length) {
        return EMPTY_PUBLIC_MURAL;
      }

      // Encontra a primeira família com mural habilitado
      let activeFamilyId: string | null = null;
      let activeConfig: MuralConfig | null = null;

      for (const fam of families) {
        const ns = fam.notification_settings as Record<string, unknown> | null;
        if (!ns || typeof ns !== "object" || !("mural" in ns)) continue;
        const cfg = normalizeMuralConfig(ns.mural);
        if (cfg.settings.enabled) {
          activeFamilyId = fam.id;
          activeConfig = cfg;
          break;
        }
      }

      if (!activeFamilyId || !activeConfig) {
        return EMPTY_PUBLIC_MURAL;
      }

      const { settings, images } = activeConfig;
      const includedSet = new Set(settings.includedTripIds);
      const eligible = images.filter((img) => {
        if (!img.enabled) return false;
        if (includedSet.size > 0 && (!img.tripId || !includedSet.has(img.tripId))) {
          return false;
        }
        return true;
      });

      // Resolve nomes das viagens associadas
      const tripIds = Array.from(
        new Set(eligible.map((img) => img.tripId).filter((id): id is string => Boolean(id))),
      );
      const tripLabelMap = new Map<string, string>();
      if (tripIds.length > 0) {
        const { data: tripsData } = await supabase
          .from("trips")
          .select("id, title, main_destination")
          .in("id", tripIds);
        for (const t of tripsData ?? []) {
          tripLabelMap.set(t.id, t.main_destination || t.title);
        }
      }

      // Gera URLs assinadas em lote
      const pathsToSign = eligible.map((img) => img.storagePath);
      const fallbackIsStoragePath =
        Boolean(settings.fallbackImage) &&
        !settings.fallbackImage.startsWith("http://") &&
        !settings.fallbackImage.startsWith("https://") &&
        !settings.fallbackImage.startsWith("/");

      if (fallbackIsStoragePath) {
        pathsToSign.push(settings.fallbackImage);
      }

      const signedMap = new Map<string, string>();
      if (pathsToSign.length > 0) {
        const { data: signedList, error: signErr } = await supabase.storage
          .from("documents")
          .createSignedUrls(pathsToSign, 60 * 60);

        if (!signErr && signedList) {
          for (const entry of signedList) {
            if (entry.path && entry.signedUrl) {
              signedMap.set(entry.path, toPublicStorageUrl(entry.signedUrl));
            }
          }
        }
      }

      const publicImages: PublicMuralImage[] = [];
      for (const img of eligible) {
        const url = signedMap.get(img.storagePath);
        if (!url) continue;
        publicImages.push({
          id: img.id,
          title: img.title,
          description: img.description,
          url,
          width: img.width || 1200,
          height: img.height || 900,
          tripId: img.tripId,
          tripLabel: img.tripId ? (tripLabelMap.get(img.tripId) ?? null) : null,
          favorite: img.favorite,
          priority: img.priority,
        });
      }

      const fallbackImageUrl = fallbackIsStoragePath
        ? (signedMap.get(settings.fallbackImage) ?? null)
        : settings.fallbackImage || null;

      return {
        enabled: true,
        layout: settings.layout,
        imagesPerView: settings.imagesPerView,
        rotationInterval: settings.rotationInterval,
        transitionDuration: settings.transitionDuration,
        randomOrder: settings.randomOrder,
        fallbackImageUrl,
        images: publicImages,
      };
    } catch (err) {
      console.error("[Mural] Erro ao carregar mural público:", err);
      return EMPTY_PUBLIC_MURAL;
    }
  },
);

const SaveMuralConfigInputSchema = z.object({
  familyId: z.string().uuid(),
  config: MuralConfigSchema,
});

/**
 * Persiste a configuração e catálogo do mural da família em notification_settings.mural.
 */
export const saveAdminMuralConfig = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(SaveMuralConfigInputSchema)
  .handler(async ({ data, context }) => {
    const supabase = context.supabase;
    const { data: fam, error: readErr } = await supabase
      .from("families")
      .select("notification_settings")
      .eq("id", data.familyId)
      .single();

    if (readErr) {
      throw new Error("Não foi possível carregar as configurações da família.");
    }

    const currentSettings =
      fam?.notification_settings && typeof fam.notification_settings === "object"
        ? (fam.notification_settings as Record<string, unknown>)
        : {};

    const nextConfig: MuralConfig = {
      ...data.config,
      updatedAt: new Date().toISOString(),
    };

    const nextNotificationSettings = {
      ...currentSettings,
      mural: nextConfig,
    } as unknown as Json;

    const { error: updateErr } = await supabase
      .from("families")
      .update({ notification_settings: nextNotificationSettings })
      .eq("id", data.familyId);

    if (updateErr) {
      throw new Error("Erro ao salvar configurações do mural.");
    }

    return nextConfig;
  });
