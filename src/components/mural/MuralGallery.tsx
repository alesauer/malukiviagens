import { useEffect, useMemo, useRef, useState } from "react";
import { selectMuralBatch, type PublicMuralImage, type PublicMuralPayload } from "@/lib/mural";
import { cn } from "@/lib/utils";

interface MuralGalleryProps {
  mural?: PublicMuralPayload | null;
  fallbackSrc: string;
  compact?: boolean;
  className?: string;
}

const ASYMMETRIC_ASPECTS = [
  "aspect-[4/5]",
  "aspect-[4/3]",
  "aspect-square",
  "aspect-[3/4]",
  "aspect-[5/4]",
  "aspect-[4/5]",
  "aspect-[4/3]",
];

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  return reduced;
}

function MuralTile({
  image,
  aspectClass,
  transitionMs,
  reducedMotion,
  onBroken,
}: {
  image: PublicMuralImage;
  aspectClass: string;
  transitionMs: number;
  reducedMotion: boolean;
  onBroken: (id: string) => void;
}) {
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setLoaded(false);
  }, [image.url]);

  return (
    <div
      className={cn(
        "group relative overflow-hidden rounded-2xl bg-muted/30 shadow-md ring-1 ring-white/15",
        aspectClass,
      )}
    >
      <img
        src={image.url}
        alt={image.title || image.tripLabel || "Recordação de viagem"}
        loading="lazy"
        onLoad={() => setLoaded(true)}
        onError={() => onBroken(image.id)}
        style={{
          transitionDuration: `${reducedMotion ? 0 : transitionMs}ms`,
        }}
        className={cn(
          "h-full w-full object-cover transition-all ease-out",
          loaded ? "opacity-100 scale-100" : "opacity-0 scale-[1.03]",
          !reducedMotion && "group-hover:scale-[1.04]",
        )}
      />
      {(image.tripLabel || image.title) && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/65 via-black/20 to-transparent px-3 pb-2.5 pt-6 opacity-85 transition-opacity group-hover:opacity-100">
          {image.tripLabel && (
            <span className="inline-block rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-medium tracking-wide text-white backdrop-blur-sm">
              {image.tripLabel}
            </span>
          )}
          {image.title && (
            <p className="mt-0.5 truncate text-xs font-medium text-white/95">{image.title}</p>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Mural fotográfico dinâmico em composição Masonry para a tela de autenticação e prévia administrativa.
 */
export function MuralGallery({ mural, fallbackSrc, compact = false, className }: MuralGalleryProps) {
  const reducedMotion = usePrefersReducedMotion();
  const [brokenIds, setBrokenIds] = useState<Set<string>>(() => new Set());

  const availablePool = useMemo(() => {
    if (!mural?.enabled) return [];
    return mural.images.filter((img) => !brokenIds.has(img.id));
  }, [mural, brokenIds]);

  const targetCount = compact
    ? Math.min(4, mural?.imagesPerView ?? 4)
    : (mural?.imagesPerView ?? 7);

  const [batch, setBatch] = useState<PublicMuralImage[]>(() =>
    selectMuralBatch(availablePool, targetCount, { randomOrder: mural?.randomOrder ?? true }),
  );
  const nextBatchRef = useRef<PublicMuralImage[]>([]);

  // Atualiza lote inicial quando pool ou configurações mudam
  useEffect(() => {
    const initial = selectMuralBatch(availablePool, targetCount, {
      randomOrder: mural?.randomOrder ?? true,
    });
    setBatch(initial);
    nextBatchRef.current = [];
  }, [availablePool, targetCount, mural?.randomOrder]);

  // Pré-carrega o próximo lote e realiza a rotação automática no intervalo configurado
  useEffect(() => {
    if (reducedMotion || !mural?.enabled || availablePool.length <= targetCount) {
      return;
    }

    const intervalMs = Math.max(4, mural.rotationInterval || 8) * 1000;
    const preloadLeadMs = Math.min(2000, Math.floor(intervalMs * 0.4));

    const prepareNext = () => {
      const next = selectMuralBatch(availablePool, targetCount, {
        randomOrder: mural.randomOrder,
        recentIds: batch.map((b) => b.id),
      });
      nextBatchRef.current = next;
      if (typeof window !== "undefined") {
        for (const item of next) {
          const img = new window.Image();
          img.src = item.url;
        }
      }
    };

    const preloadTimer = window.setTimeout(prepareNext, Math.max(500, intervalMs - preloadLeadMs));
    const rotateTimer = window.setInterval(() => {
      if (nextBatchRef.current.length > 0) {
        setBatch(nextBatchRef.current);
        nextBatchRef.current = [];
      } else {
        setBatch((prev) =>
          selectMuralBatch(availablePool, targetCount, {
            randomOrder: mural.randomOrder,
            recentIds: prev.map((b) => b.id),
          }),
        );
      }
      window.setTimeout(prepareNext, Math.max(500, intervalMs - preloadLeadMs));
    }, intervalMs);

    return () => {
      window.clearTimeout(preloadTimer);
      window.clearInterval(rotateTimer);
    };
  }, [
    reducedMotion,
    mural?.enabled,
    mural?.rotationInterval,
    mural?.randomOrder,
    availablePool,
    targetCount,
    batch,
  ]);

  const handleBroken = (id: string) => {
    setBrokenIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  const resolvedFallback = mural?.fallbackImageUrl || fallbackSrc;

  // Fallback clássico quando desativado ou sem imagens válidas
  if (!mural?.enabled || batch.length === 0) {
    return (
      <div className={cn("relative h-full w-full overflow-hidden", className)}>
        <img
          src={resolvedFallback}
          alt="Família caminhando à beira-mar no pôr do sol"
          className="absolute inset-0 h-full w-full object-cover"
          width={1600}
          height={1008}
        />
        <div className="absolute inset-0 bg-hero-fade" />
        {!compact && (
          <p className="absolute bottom-10 left-10 max-w-sm font-display text-3xl text-primary-foreground">
            Cada viagem da família, organizada num lugar só.
          </p>
        )}
      </div>
    );
  }

  const colCount = compact ? 2 : mural.layout === "editorial" ? 2 : 3;
  const columns: PublicMuralImage[][] = Array.from({ length: colCount }, () => []);
  batch.forEach((img, idx) => {
    columns[idx % colCount].push(img);
  });

  const transitionMs = mural.transitionDuration || 800;

  return (
    <div
      className={cn(
        "relative h-full w-full overflow-hidden bg-gradient-to-br from-slate-950 via-teal-950 to-slate-900",
        className,
      )}
    >
      <div
        className={cn(
          "grid h-full w-full gap-3 p-4 sm:p-6",
          colCount === 2 ? "grid-cols-2" : "grid-cols-2 xl:grid-cols-3",
        )}
      >
        {columns.map((col, colIdx) => (
          <div
            key={colIdx}
            className={cn(
              "flex flex-col gap-3",
              !compact && mural.layout === "masonry-asymmetric" && colIdx === 1 && "pt-8",
              !compact && mural.layout === "masonry-asymmetric" && colIdx === 2 && "pt-3",
            )}
          >
            {col.map((img, itemIdx) => {
              const aspectClass =
                mural.layout === "masonry-balanced"
                  ? "aspect-[4/3]"
                  : mural.layout === "editorial" && colIdx === 0 && itemIdx === 0
                    ? "aspect-[3/4]"
                    : ASYMMETRIC_ASPECTS[(colIdx * 3 + itemIdx) % ASYMMETRIC_ASPECTS.length];

              return (
                <MuralTile
                  key={`${img.id}-${itemIdx}`}
                  image={img}
                  aspectClass={aspectClass}
                  transitionMs={transitionMs}
                  reducedMotion={reducedMotion}
                  onBroken={handleBroken}
                />
              );
            })}
          </div>
        ))}
      </div>

      {/* Vinheta suave para contraste do slogan */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-black/75 via-black/35 to-transparent" />
      {!compact && (
        <div className="pointer-events-none absolute bottom-8 left-8 right-8 max-w-md">
          <p className="font-display text-2xl leading-snug text-white drop-shadow-sm xl:text-3xl">
            Cada viagem da família, organizada num lugar só.
          </p>
        </div>
      )}
    </div>
  );
}
