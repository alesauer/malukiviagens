import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ArrowRight, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import hero from "@/assets/hero-family-travel.jpg";
import { getPublicMural } from "@/lib/mural.functions";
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

  const [slideIdx, setSlideIdx] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const slides = mural?.enabled && mural.images.length > 0 ? mural.images : [];

  useEffect(() => {
    if (reducedMotion || slides.length <= 1) return;
    const intervalMs = Math.max(5, mural?.rotationInterval || 8) * 1000;
    const timer = window.setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % slides.length);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [reducedMotion, slides.length, mural?.rotationInterval]);

  const activeSlide = slides[slideIdx] ?? null;
  const heroBgSrc = activeSlide?.url || mural?.fallbackImageUrl || hero;

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Hero Cinematográfico */}
      <section className="relative min-h-[92vh] overflow-hidden bg-slate-950">
        <img
          key={heroBgSrc}
          src={heroBgSrc}
          alt={activeSlide?.title || "Família caminhando à beira-mar no pôr do sol"}
          className={cn(
            "absolute inset-0 h-full w-full object-cover transition-all duration-1000 ease-out",
            !reducedMotion && "scale-105",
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

              {activeSlide?.tripLabel && (
                <p className="mt-6 text-xs text-white/70">
                  Foto real do mural: <span className="font-medium text-white/90">{activeSlide.tripLabel}</span>
                </p>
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
