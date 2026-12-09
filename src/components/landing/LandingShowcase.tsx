import { useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  BellRing,
  CalendarDays,
  CheckCircle2,
  FileLock2,
  Luggage,
  MapPin,
  Plane,
  ShieldCheck,
  Sparkles,
  Users,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/**
 * Cards flutuantes em glassmorphism exibidos no lado direito do Hero no desktop.
 */
export function HeroFloatingPreview() {
  return (
    <div className="relative hidden lg:flex flex-col gap-4 w-full max-w-md ml-auto">
      {/* Card 1: Próxima viagem / Voo */}
      <div className="rounded-3xl border border-white/20 bg-black/35 p-5 text-white shadow-2xl backdrop-blur-xl">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/20 px-2.5 py-1 text-[11px] font-medium text-emerald-200">
            <Plane className="size-3.5" /> Em contagem regressiva
          </span>
          <span className="text-xs text-white/70">14 dias</span>
        </div>
        <div className="mt-3 flex items-baseline justify-between">
          <div>
            <p className="font-display text-xl font-semibold">Lisboa &amp; Paris</p>
            <p className="text-xs text-white/75">4 viajantes • 12 dias de roteiro</p>
          </div>
          <span className="rounded-xl bg-white/15 px-2.5 py-1 text-xs font-medium">GRU → LIS</span>
        </div>
      </div>

      {/* Card 2 + 3 lado a lado */}
      <div className="grid grid-cols-2 gap-4">
        <div className="rounded-3xl border border-white/20 bg-black/35 p-4 text-white shadow-xl backdrop-blur-xl">
          <div className="flex items-center gap-2 text-xs text-white/75">
            <Wallet className="size-4 text-accent" />
            <span>Orçamento</span>
          </div>
          <p className="mt-2 font-display text-lg font-semibold">R$ 18.400</p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
            <div className="h-full w-[68%] rounded-full bg-accent" />
          </div>
          <p className="mt-1.5 text-[11px] text-white/70">68% planejado em R$</p>
        </div>

        <div className="rounded-3xl border border-white/20 bg-black/35 p-4 text-white shadow-xl backdrop-blur-xl">
          <div className="flex items-center gap-2 text-xs text-white/75">
            <FileLock2 className="size-4 text-emerald-300" />
            <span>Cofre privado</span>
          </div>
          <p className="mt-2 font-display text-lg font-semibold">100% seguro</p>
          <p className="mt-1.5 text-[11px] leading-relaxed text-white/75">
            Passaportes, vouchers e apólices visíveis só para a família.
          </p>
        </div>
      </div>
    </div>
  );
}

/**
 * Bento Grid com os pilares do Maluki Viagens.
 */
export function FeaturesBentoSection() {
  return (
    <section id="recursos" className="mx-auto max-w-6xl px-6 py-20 sm:py-24">
      <div className="max-w-2xl">
        <Badge variant="secondary" className="rounded-full px-3 py-1 text-xs font-medium">
          Tudo num só lugar
        </Badge>
        <h2 className="mt-4 font-display text-3xl font-semibold tracking-tight text-foreground sm:text-5xl">
          Chega de dez planilhas e prints perdidos no grupo.
        </h2>
        <p className="mt-3 text-base text-muted-foreground sm:text-lg">
          Cada detalhe da viagem organizado com clareza para toda a família acompanhar pelo celular.
        </p>
      </div>

      <div className="mt-12 grid gap-5 md:grid-cols-6">
        {/* Card grande 1: Roteiro */}
        <div className="group rounded-3xl border border-border/70 bg-card p-6 shadow-soft transition hover:-translate-y-0.5 hover:shadow-md md:col-span-4">
          <div className="flex items-center gap-2 text-accent">
            <CalendarDays className="size-5" />
            <span className="text-xs font-semibold uppercase tracking-wider">Roteiro dia a dia</span>
          </div>
          <h3 className="mt-3 font-display text-2xl font-semibold">
            Cada dia com horários, mapas e reservas conectadas
          </h3>
          <p className="mt-2 max-w-xl text-sm text-muted-foreground">
            Veja o que vem a seguir sem procurar em PDFs. Passeios, voos e hotéis aparecem na ordem certa do dia.
          </p>

          <div className="mt-6 grid gap-2.5 sm:grid-cols-3">
            {[
              { time: "09:00", label: "Café no Chiado", tag: "Passeio" },
              { time: "14:30", label: "Torre de Belém", tag: "Ingresso" },
              { time: "20:00", label: "Jantar em Alfama", tag: "Reserva" },
            ].map((slot) => (
              <div key={slot.time} className="rounded-2xl border border-border/60 bg-background/80 p-3">
                <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                  <span className="font-semibold text-foreground">{slot.time}</span>
                  <span className="rounded-full bg-secondary px-2 py-0.5">{slot.tag}</span>
                </div>
                <p className="mt-1.5 text-xs font-medium text-foreground">{slot.label}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Card 2: Gastos */}
        <div className="rounded-3xl border border-border/70 bg-card p-6 shadow-soft transition hover:-translate-y-0.5 hover:shadow-md md:col-span-2">
          <div className="flex items-center gap-2 text-primary">
            <Wallet className="size-5" />
            <span className="text-xs font-semibold uppercase tracking-wider">Financeiro</span>
          </div>
          <h3 className="mt-3 font-display text-2xl font-semibold">Gastos sob controle</h3>
          <p className="mt-2 text-sm text-muted-foreground">
            Orçamento vs. gasto real por categoria, sempre convertido para reais.
          </p>
          <div className="mt-6 space-y-3 rounded-2xl border border-border/60 bg-background/80 p-4">
            <div className="flex justify-between text-xs">
              <span className="text-muted-foreground">Hospedagem</span>
              <span className="font-semibold">R$ 6.200</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-secondary">
              <div className="h-full w-3/4 rounded-full bg-primary" />
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-muted-foreground">Passeios</span>
              <span className="font-semibold">R$ 2.150</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-secondary">
              <div className="h-full w-1/2 rounded-full bg-accent" />
            </div>
          </div>
        </div>

        {/* Card 3: Documentos */}
        <div className="rounded-3xl border border-border/70 bg-card p-6 shadow-soft transition hover:-translate-y-0.5 hover:shadow-md md:col-span-2">
          <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
            <FileLock2 className="size-5" />
            <span className="text-xs font-semibold uppercase tracking-wider">Privacidade</span>
          </div>
          <h3 className="mt-3 font-display text-xl font-semibold">Documentos protegidos</h3>
          <p className="mt-2 text-sm text-muted-foreground">
            Passaportes, comprovantes e cartões de embarque com acesso exclusivo por família e por viagem.
          </p>
          <div className="mt-5 flex items-center gap-2 rounded-2xl bg-emerald-500/10 px-3 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
            <ShieldCheck className="size-4 shrink-0" />
            <span>Bucket privado com links temporários</span>
          </div>
        </div>

        {/* Card 4: Assistente IA */}
        <div className="rounded-3xl border border-border/70 bg-card p-6 shadow-soft transition hover:-translate-y-0.5 hover:shadow-md md:col-span-2">
          <div className="flex items-center gap-2 text-accent">
            <Sparkles className="size-5" />
            <span className="text-xs font-semibold uppercase tracking-wider">Assistente IA</span>
          </div>
          <h3 className="mt-3 font-display text-xl font-semibold">Sugestões em segundos</h3>
          <p className="mt-2 text-sm text-muted-foreground">
            Peça roteiros personalizados, dicas locais e sugestões de atividades considerando crianças e ritmo da família.
          </p>
          <div className="mt-4 rounded-2xl border border-border/60 bg-background/80 p-3 text-xs text-muted-foreground italic">
            “Monte um dia leve em Gramado com crianças e parada para chocolate quente…”
          </div>
        </div>

        {/* Card 5: Família & Alertas */}
        <div className="rounded-3xl border border-border/70 bg-card p-6 shadow-soft transition hover:-translate-y-0.5 hover:shadow-md md:col-span-2">
          <div className="flex items-center gap-2 text-primary">
            <Users className="size-5" />
            <span className="text-xs font-semibold uppercase tracking-wider">Família &amp; Alertas</span>
          </div>
          <h3 className="mt-3 font-display text-xl font-semibold">Todos na mesma página</h3>
          <p className="mt-2 text-sm text-muted-foreground">
            Convide familiares, controle quem acessa cada viagem e receba lembretes de check-in no WhatsApp.
          </p>
          <div className="mt-5 flex items-center gap-2 rounded-2xl bg-primary/10 px-3 py-2.5 text-xs font-medium text-primary">
            <BellRing className="size-4 shrink-0" />
            <span>Alertas automáticos antes do embarque</span>
          </div>
        </div>
      </div>
    </section>
  );
}

type ShowcaseTab = "roteiro" | "orcamento" | "documentos";

/**
 * Showcase interativo com 3 abas clicáveis mostrando o app por dentro.
 */
export function InteractiveProductShowcase() {
  const [tab, setTab] = useState<ShowcaseTab>("roteiro");

  const tabs: Array<{ id: ShowcaseTab; label: string; icon: typeof CalendarDays }> = [
    { id: "roteiro", label: "Roteiro", icon: CalendarDays },
    { id: "orcamento", label: "Orçamento", icon: Wallet },
    { id: "documentos", label: "Documentos & Mala", icon: Luggage },
  ];

  return (
    <section id="por-dentro" className="border-y border-border/60 bg-secondary/35 py-20 sm:py-24">
      <div className="mx-auto max-w-6xl px-6">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="max-w-xl">
            <Badge variant="outline" className="rounded-full px-3 py-1 text-xs">
              Veja por dentro
            </Badge>
            <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight sm:text-4xl">
              Interface limpa, feita para usar em viagem.
            </h2>
          </div>

          <div className="inline-flex rounded-2xl border border-border/70 bg-card p-1 shadow-xs">
            {tabs.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium transition sm:text-sm",
                    active
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Icon className="size-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-10 rounded-3xl border border-border/70 bg-card p-6 shadow-soft sm:p-8">
          {tab === "roteiro" && (
            <div className="grid gap-6 md:grid-cols-3">
              {[
                {
                  day: "Dia 1 • Chegada",
                  place: "Centro Histórico",
                  items: ["Check-in no hotel às 15h", "Caminhada leve na praça", "Jantar de boas-vindas"],
                },
                {
                  day: "Dia 2 • Passeio",
                  place: "Parque & Mirante",
                  items: ["Saída às 09h com link do Maps", "Almoço reservado para 4 pessoas", "Pôr do sol no mirante"],
                },
                {
                  day: "Dia 3 • Cultura",
                  place: "Museu & Mercado",
                  items: ["Ingressos anexados na atividade", "Tarde livre para compras", "Checklist de retorno"],
                },
              ].map((card) => (
                <div key={card.day} className="rounded-2xl border border-border/60 bg-background p-5">
                  <span className="text-xs font-semibold text-accent">{card.day}</span>
                  <h3 className="mt-1 flex items-center gap-1.5 font-display text-lg font-semibold">
                    <MapPin className="size-4 text-primary" />
                    {card.place}
                  </h3>
                  <ul className="mt-4 space-y-2.5">
                    {card.items.map((it) => (
                      <li key={it} className="flex items-start gap-2 text-xs text-muted-foreground">
                        <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-500" />
                        <span>{it}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}

          {tab === "orcamento" && (
            <div className="grid gap-6 md:grid-cols-2 md:items-center">
              <div className="space-y-3">
                <h3 className="font-display text-2xl font-semibold">Previsibilidade em reais do início ao fim</h3>
                <p className="text-sm text-muted-foreground">
                  Acompanhe quanto foi previsto, quanto já foi pago e quanto ainda falta por categoria — sem fórmulas quebradas.
                </p>
              </div>
              <div className="space-y-3 rounded-2xl border border-border/60 bg-background p-5">
                {[
                  { cat: "Passagens aéreas", spent: "R$ 8.900", pct: "w-[88%]" },
                  { cat: "Hospedagem", spent: "R$ 6.200", pct: "w-[70%]" },
                  { cat: "Alimentação e passeios", spent: "R$ 3.300", pct: "w-[45%]" },
                ].map((row) => (
                  <div key={row.cat} className="space-y-1.5">
                    <div className="flex justify-between text-xs font-medium">
                      <span>{row.cat}</span>
                      <span>{row.spent}</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-secondary">
                      <div className={cn("h-full rounded-full bg-primary", row.pct)} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === "documentos" && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[
                { title: "Passaportes da Família", meta: "PDF • Acesso restrito à família" },
                { title: "Vouchers de Hotel & Carro", meta: "Vinculados às reservas do roteiro" },
                { title: "Checklist de Malas", meta: "Itens por pessoa e por clima" },
              ].map((doc) => (
                <div key={doc.title} className="rounded-2xl border border-border/60 bg-background p-5">
                  <FileLock2 className="size-5 text-primary" />
                  <h3 className="mt-3 font-display text-lg font-semibold">{doc.title}</h3>
                  <p className="mt-1 text-xs text-muted-foreground">{doc.meta}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/**
 * Seção de 3 passos + CTA final + Rodapé editorial.
 */
export function HowItWorksAndFooter() {
  const steps = [
    {
      num: "01",
      title: "Crie sua viagem",
      desc: "Informe destino, datas e orçamento inicial. O Maluki prepara a estrutura em segundos.",
    },
    {
      num: "02",
      title: "Convide quem vai junto",
      desc: "Adicione familiares ou envie o código por e-mail e celular definindo quais viagens cada um acessa.",
    },
    {
      num: "03",
      title: "Viaje com tudo à mão",
      desc: "Acesse roteiros, mapas, reservas, gastos e documentos do celular, sem depender de arquivos soltos.",
    },
  ];

  return (
    <>
      <section id="como-funciona" className="mx-auto max-w-6xl px-6 py-20 sm:py-24">
        <div className="text-center max-w-2xl mx-auto">
          <Badge variant="secondary" className="rounded-full px-3 py-1 text-xs">
            Simples desde o primeiro minuto
          </Badge>
          <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight sm:text-4xl">
            Da ideia ao embarque em 3 passos
          </h2>
        </div>

        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {steps.map((s) => (
            <div key={s.num} className="rounded-3xl border border-border/70 bg-card p-6 shadow-soft">
              <span className="font-display text-3xl font-semibold text-accent">{s.num}</span>
              <h3 className="mt-3 font-display text-xl font-semibold">{s.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{s.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* CTA final */}
      <section className="mx-auto max-w-6xl px-6 pb-20">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-teal-950 to-slate-900 px-8 py-14 text-white shadow-xl sm:px-12 sm:py-16">
          <div className="max-w-2xl">
            <h2 className="font-display text-3xl font-semibold tracking-tight sm:text-5xl">
              Pronto para organizar a próxima aventura em família?
            </h2>
            <p className="mt-4 text-sm text-white/80 sm:text-base">
              Crie sua conta gratuitamente e centralize roteiros, reservas, despesas e memórias em um único espaço privado.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild variant="hero" size="lg" className="h-12 px-7 text-base">
                <Link to="/auth">
                  Começar grátis <ArrowRight className="ml-2 size-4" />
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-border/60 py-8 text-center text-xs text-muted-foreground">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-6 sm:flex-row">
          <span className="font-display text-base font-semibold text-foreground">
            Maluki<span className="text-accent">.</span>
          </span>
          <span>Planejador privado de viagens em família</span>
        </div>
      </footer>
    </>
  );
}
