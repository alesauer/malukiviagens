import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Camera, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import hero from "@/assets/hero-family-travel.jpg";
import { getPublicMural } from "@/lib/mural.functions";
import { selectMuralBatch, type PublicMuralImage } from "@/lib/mural";
import {
  FeaturesBentoSection,
  HeroFloatingPreview,
  HowItWorksAndFooter,
  InteractiveProductShowcase,
} from "@/components/landing/LandingShowcase";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Maluki Viagens — viagens em família, sem planilha" },
      {
        name: "description",
        content:
          "Roteiro dia a dia, reservas, gastos em R$, checklists e documentos da família num só lugar.",
      },
      { property: "og:title", content: "Maluki Viagens — viagens em família, sem planilha" },
      {
        property: "og:description",
        content:
          "Roteiro dia a dia, reservas, gastos em R$, checklists e documentos da família num só lugar.",
      },
    ],
  }),
  component: Index,
});

function Index() {
  const { data: mural } = useQuery({
    queryKey: ["public-mural"],
    queryFn: () => getPublicMural(),
    staleTime: 1000 * 60 * 5,
    retry: false,
  });

  const [activeSlide, setActiveSlide] = useState<PublicMuralImage | null>(null);
  const [prevSlide, setPrevSlide] = useState<PublicMuralImage | null>(null);
  const [currentLoaded, setCurrentLoaded] = useState(true);
  const [brokenIds, setBrokenIds] = useState<string[]>([]);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const availableImages = useMemo(
    () => (mural?.enabled ? mural.images.filter((img) => !brokenIds.includes(img.id)) : []),
    [mural, brokenIds],
  );

  // Sorteia a foto inicial aleatoriamente no cliente assim que o mural carregar
  useEffect(() => {
    if (availableImages.length === 0) {
      setActiveSlide(null);
      setPrevSlide(null);
      return;
    }
    if (!activeSlide || !availableImages.some((img) => img.id === activeSlide.id)) {
      const [picked] = selectMuralBatch(availableImages, 1, { randomOrder: true });
      if (picked) {
        setCurrentLoaded(false);
        setActiveSlide(picked);
      }
    }
  }, [availableImages, activeSlide]);

  // Rotação aleatória com pré-carregamento da próxima imagem
  useEffect(() => {
    if (reducedMotion || availableImages.length <= 1 || !activeSlide) return;
    const intervalMs = Math.max(5, mural?.rotationInterval || 8) * 1000;
    let cancelled = false;

    const timer = window.setInterval(() => {
      const [next] = selectMuralBatch(availableImages, 1, {
        randomOrder: true,
        recentIds: [activeSlide.id],
      });
      if (!next || next.id === activeSlide.id) return;

      const preloader = new Image();
      preloader.onload = () => {
        if (cancelled) return;
        setPrevSlide(activeSlide);
        setCurrentLoaded(false);
        setActiveSlide(next);
      };
      preloader.onerror = () => {
        if (cancelled) return;
        setBrokenIds((prev) => (prev.includes(next.id) ? prev : [...prev, next.id]));
      };
      preloader.src = next.url;
    }, intervalMs);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [reducedMotion, availableImages, activeSlide, mural?.rotationInterval]);

  const heroBgSrc = activeSlide?.url || mural?.fallbackImageUrl || hero;
  const transitionMs = Math.max(400, Math.min(2000, mural?.transitionMs || 800));

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Hero Cinematográfico */}
      <section className="relative min-h-[92vh] overflow-hidden bg-slate-950">
        {prevSlide && prevSlide.url !== heroBgSrc && (
          <img
            src={prevSlide.url}
            alt=""
            aria-hidden="true"
            className={cn(
              "absolute inset-0 h-full w-full object-cover",
              !reducedMotion && "scale-105",
            )}
            width={1600}
            height={1008}
          />
        )}
        <img
          key={heroBgSrc}
          src={heroBgSrc}
          alt={activeSlide?.title || activeSlide?.tripLabel || "Família caminhando à beira-mar no pôr do sol"}
          onLoad={() => setCurrentLoaded(true)}
          onError={() => {
            if (activeSlide) {
              setBrokenIds((prev) => (prev.includes(activeSlide.id) ? prev : [...prev, activeSlide.id]));
            }
          }}
          style={{ transitionDuration: `${transitionMs}ms` }}
          className={cn(
            "absolute inset-0 h-full w-full object-cover transition-opacity ease-out",
            !reducedMotion && "scale-105",
            currentLoaded || !prevSlide ? "opacity-100" : "opacity-0",
          )}
          width={1600}
          height={1008}
        />
        <div className="absolute inset-0 bg-hero-fade" />
        <div className="absolute inset-0 bg-gradient-to-r from-black/70 via-black/35 to-black/25" />

        <div className="relative mx-auto flex min-h-[92vh] max-w-6xl flex-col px-6">
          {/* Header em glassmorphism */}
          <header className="mt-4 flex h-16 items-center justify-between rounded-2xl border border-white/15 bg-black/25 px-4 sm:px-6 backdrop-blur-md">
            <span className="font-display text-2xl font-semibold text-white">
              Maluki<span className="text-accent">.</span>
            </span>

            <nav className="hidden items-center gap-6 text-sm font-medium text-white/80 md:flex">
              <a href="#recursos" className="transition hover:text-white">
                Recursos
              </a>
              <a href="#por-dentro" className="transition hover:text-white">
                Por dentro
              </a>
              <a href="#como-funciona" className="transition hover:text-white">
                Como funciona
              </a>
            </nav>

            <Link
              to="/auth"
              className="rounded-full border border-white/25 bg-white/10 px-4 py-1.5 text-sm font-medium text-white backdrop-blur-md transition hover:bg-white/20"
            >
              Entrar
            </Link>
          </header>

          {/* Conteúdo principal do Hero */}
          <div className="my-auto grid items-center gap-10 py-14 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 text-xs font-medium text-white/95 backdrop-blur-md">
                <Sparkles className="size-3.5 text-accent" />
                <span>Planejador privado da família • Sem planilhas</span>
              </div>

              <h1 className="mt-5 font-display text-5xl font-semibold leading-[1.03] tracking-tight text-white md:text-7xl">
                A próxima viagem da família começa aqui.
              </h1>

              <p className="mt-6 max-w-xl text-base leading-relaxed text-white/85 sm:text-lg">
                Roteiro dia a dia, reservas, gastos em reais, malas e documentos — tudo organizado e compartilhado com quem viaja com você.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Button asChild variant="hero" size="lg" className="h-12 px-8 text-base shadow-xl">
                  <Link to="/auth">
                    Começar grátis <ArrowRight className="ml-2 size-4" />
                  </Link>
                </Button>
                <a
                  href="#recursos"
                  className="inline-flex h-12 items-center rounded-xl border border-white/25 bg-white/10 px-6 text-sm font-medium text-white backdrop-blur-md transition hover:bg-white/20"
                >
                  Ver recursos
                </a>
              </div>

              {(activeSlide?.tripLabel || activeSlide?.title) && (
                <div className="mt-6 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/30 px-3 py-1 text-xs text-white/85 backdrop-blur-md">
                  <Camera className="size-3.5 text-accent" />
                  <span>
                    Foto real da família:{" "}
                    <span className="font-medium text-white">{activeSlide.tripLabel || activeSlide.title}</span>
                  </span>
                </div>
              )}
            </div>

            <div className="lg:col-span-5">
              <HeroFloatingPreview />
            </div>
          </div>
        </div>
      </section>

      <FeaturesBentoSection />
      <InteractiveProductShowcase />
      <HowItWorksAndFooter />
    </div>
  );
}
