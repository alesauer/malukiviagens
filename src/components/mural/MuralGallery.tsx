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

const POLAROID_TILTS = [
  "-rotate-2",
  "rotate-2",
  "-rotate-1",
  "rotate-3",
  "-rotate-3",
  "rotate-1",
];

const BENTO_SPANS = [
  "col-span-2 row-span-3",
  "col-span-2 row-span-2",
  "col-span-1 row-span-2",
  "col-span-1 row-span-2",
  "col-span-2 row-span-1",
  "col-span-2 row-span-1",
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
  className,
}: {
  image: PublicMuralImage;
  aspectClass?: string;
  transitionMs: number;
  reducedMotion: boolean;
  onBroken: (id: string) => void;
  className?: string;
}) {
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setLoaded(false);
  }, [image.url]);

  return (
    <div
      className={cn(
        "group relative overflow-hidden rounded-2xl bg-muted/30 shadow-lg ring-1 ring-white/15",
        aspectClass,
        className,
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
          loaded ? "opacity-100 scale-100" : "opacity-0 scale-[1.04]",
          !reducedMotion && "group-hover:scale-[1.05]",
        )}
      />
      {(image.tripLabel || image.title) && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 via-black/25 to-transparent px-3 pb-2.5 pt-7 opacity-90 transition-opacity group-hover:opacity-100">
          {image.tripLabel && (
            <span className="inline-block rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-medium tracking-wide text-white backdrop-blur-md">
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

function PolaroidTile({
  image,
  tiltClass,
  transitionMs,
  reducedMotion,
  onBroken,
}: {
  image: PublicMuralImage;
  tiltClass: string;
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
        "group relative flex flex-col rounded-sm bg-stone-50 p-2 pb-5 shadow-2xl ring-1 ring-black/15 transition-all duration-500",
        !reducedMotion && tiltClass,
        !reducedMotion && "hover:z-20 hover:rotate-0 hover:scale-[1.04]",
      )}
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-stone-200">
        <img
          src={image.url}
          alt={image.title || image.tripLabel || "Recordação Polaroid"}
          loading="lazy"
          onLoad={() => setLoaded(true)}
          onError={() => onBroken(image.id)}
          style={{
            transitionDuration: `${reducedMotion ? 0 : transitionMs}ms`,
          }}
          className={cn(
            "h-full w-full object-cover transition-opacity ease-out",
            loaded ? "opacity-100" : "opacity-0",
          )}
        />
      </div>
      <div className="mt-2 flex items-center justify-between gap-2 px-0.5">
        <p className="truncate font-display text-xs font-medium text-stone-800">
          {image.title || image.tripLabel || "Memória de viagem"}
        </p>
        {image.tripLabel && image.title && (
          <span className="shrink-0 rounded-full bg-stone-200 px-1.5 py-0.5 text-[9px] font-medium text-stone-600">
            {image.tripLabel}
          </span>
        )}
      </div>
    </div>
  );
}

function CinemaKenBurnsView({
  batch,
  transitionMs,
  rotationSec,
  reducedMotion,
  compact,
  onBroken,
}: {
  batch: PublicMuralImage[];
  transitionMs: number;
  rotationSec: number;
  reducedMotion: boolean;
  compact: boolean;
  onBroken: (id: string) => void;
}) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    setActiveIndex(0);
  }, [batch]);

  useEffect(() => {
    if (reducedMotion || batch.length <= 1) return;
    const stepMs = Math.max(3500, Math.floor((rotationSec * 1000) / Math.min(batch.length, 4)));
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % batch.length);
    }, stepMs);
    return () => window.clearInterval(timer);
  }, [batch.length, rotationSec, reducedMotion]);

  useEffect(() => {
    if (reducedMotion) return;
    setZoomed(false);
    const t = window.setTimeout(() => setZoomed(true), 60);
    return () => window.clearTimeout(t);
  }, [activeIndex, reducedMotion]);

  const current = batch[activeIndex] ?? batch[0];
  if (!current) return null;

  return (
    <div className="relative h-full w-full overflow-hidden bg-slate-950">
      <img
        key={current.id}
        src={current.url}
        alt={current.title || current.tripLabel || "Recordação em destaque"}
        onError={() => onBroken(current.id)}
        style={{
          transitionDuration: `${reducedMotion ? 0 : Math.max(transitionMs, 1200)}ms`,
        }}
        className={cn(
          "absolute inset-0 h-full w-full object-cover transition-transform ease-out",
          !reducedMotion && zoomed ? "scale-110" : "scale-100",
        )}
      />

      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-black/25" />

      {/* Metadados da foto em destaque */}
      <div className={cn("absolute left-6 right-6 z-10", compact ? "bottom-3" : "bottom-24 left-8")}>
        {current.tripLabel && (
          <span className="inline-flex items-center rounded-full border border-white/25 bg-white/15 px-3 py-1 text-[11px] font-medium text-white backdrop-blur-md">
            {current.tripLabel}
          </span>
        )}
        {current.title && (
          <p className="mt-1.5 text-sm font-medium text-white/95 drop-shadow-sm">{current.title}</p>
        )}
      </div>

      {/* Miniaturas de controle rápido no desktop */}
      {!compact && batch.length > 1 && (
        <div className="absolute bottom-8 right-8 z-20 flex items-center gap-2 rounded-2xl border border-white/15 bg-black/40 p-1.5 backdrop-blur-md">
          {batch.slice(0, 5).map((item, idx) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveIndex(idx)}
              className={cn(
                "relative h-11 w-14 overflow-hidden rounded-xl transition-all",
                idx === activeIndex
                  ? "ring-2 ring-white scale-105 opacity-100"
                  : "opacity-60 hover:opacity-95",
              )}
            >
              <img src={item.url} alt="" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Mural fotográfico dinâmico com múltiplos estilos visuais para a tela de autenticação e prévia administrativa.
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
    : mural?.layout === "bento-showcase"
      ? Math.min(6, mural?.imagesPerView ?? 6)
      : (mural?.imagesPerView ?? 7);

  const [batch, setBatch] = useState<PublicMuralImage[]>(() =>
    selectMuralBatch(availablePool, targetCount, { randomOrder: mural?.randomOrder ?? true }),
  );
  const nextBatchRef = useRef<PublicMuralImage[]>([]);

  useEffect(() => {
    const initial = selectMuralBatch(availablePool, targetCount, {
      randomOrder: mural?.randomOrder ?? true,
    });
    setBatch(initial);
    nextBatchRef.current = [];
  }, [availablePool, targetCount, mural?.randomOrder]);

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

  const transitionMs = mural.transitionDuration || 800;

  // Modo Cinema Ken Burns
  if (mural.layout === "cinema-kenburns") {
    return (
      <div className={cn("relative h-full w-full overflow-hidden", className)}>
        <CinemaKenBurnsView
          batch={batch}
          transitionMs={transitionMs}
          rotationSec={mural.rotationInterval}
          reducedMotion={reducedMotion}
          compact={compact}
          onBroken={handleBroken}
        />
        {!compact && (
          <div className="pointer-events-none absolute bottom-8 left-8 z-20 max-w-md">
            <p className="font-display text-2xl leading-snug text-white drop-shadow-sm xl:text-3xl">
              Cada viagem da família, organizada num lugar só.
            </p>
          </div>
        )}
      </div>
    );
  }

  // Modo Bento Showcase (Apple-style)
  if (mural.layout === "bento-showcase" && !compact) {
    return (
      <div
        className={cn(
          "relative h-full w-full overflow-hidden bg-gradient-to-br from-slate-950 via-teal-950 to-slate-900 p-5",
          className,
        )}
      >
        <div className="grid h-full w-full grid-cols-4 grid-rows-4 gap-3">
          {batch.slice(0, 6).map((img, idx) => (
            <MuralTile
              key={`${img.id}-${idx}`}
              image={img}
              className={BENTO_SPANS[idx] ?? "col-span-1 row-span-1"}
              transitionMs={transitionMs}
              reducedMotion={reducedMotion}
              onBroken={handleBroken}
            />
          ))}
        </div>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-black/80 via-black/35 to-transparent" />
        <div className="pointer-events-none absolute bottom-8 left-8 right-8 max-w-md">
          <p className="font-display text-2xl leading-snug text-white drop-shadow-sm xl:text-3xl">
            Cada viagem da família, organizada num lugar só.
          </p>
        </div>
      </div>
    );
  }

  // Modo Álbum Polaroid
  if (mural.layout === "polaroid-scrapbook") {
    return (
      <div
        className={cn(
          "relative h-full w-full overflow-hidden bg-gradient-to-br from-stone-900 via-stone-800 to-neutral-900",
          className,
        )}
      >
        <div
          className={cn(
            "grid h-full w-full content-center gap-5 p-6",
            compact ? "grid-cols-2 gap-3 p-3" : "grid-cols-2 xl:grid-cols-3",
          )}
        >
          {batch.map((img, idx) => (
            <PolaroidTile
              key={`${img.id}-${idx}`}
              image={img}
              tiltClass={POLAROID_TILTS[idx % POLAROID_TILTS.length]}
              transitionMs={transitionMs}
              reducedMotion={reducedMotion}
              onBroken={handleBroken}
            />
          ))}
        </div>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-black/80 via-black/35 to-transparent" />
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

  // Modos Masonry (Assimétrico, Equilibrado, Editorial)
  const colCount = compact ? 2 : mural.layout === "editorial" ? 2 : 3;
  const columns: PublicMuralImage[][] = Array.from({ length: colCount }, () => []);
  batch.forEach((img, idx) => {
    columns[idx % colCount].push(img);
  });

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
