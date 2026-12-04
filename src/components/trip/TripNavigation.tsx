import { useState } from "react";
import { Check, ChevronDown, ChevronRight } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import {
  TRIP_NAV_CATEGORIES,
  getCategoryBadgeCount,
  getCategoryForTab,
  getTabMeta,
  type TripCategoryConfig,
  type TripTabId,
} from "@/lib/trip-navigation";

export type TripNavigationProps = {
  activeTab: TripTabId;
  onSelectTab: (tab: TripTabId) => void;
  counts?: Partial<Record<TripTabId, number>>;
};

export function TripNavigation({
  activeTab,
  onSelectTab,
  counts = {},
}: TripNavigationProps) {
  const [mobileSheetCategory, setMobileSheetCategory] =
    useState<TripCategoryConfig | null>(null);

  const activeCategory = getCategoryForTab(activeTab);
  const activeItemMeta = getTabMeta(activeTab);

  function handleMobileCategoryClick(category: TripCategoryConfig) {
    if (category.directTab) {
      setMobileSheetCategory(null);
      onSelectTab(category.directTab);
      return;
    }
    setMobileSheetCategory(category);
  }

  function handleMobileItemSelect(tabId: TripTabId) {
    setMobileSheetCategory(null);
    onSelectTab(tabId);
  }

  return (
    <>
      {/* Navegação horizontal para Tablet e Desktop */}
      <nav
        aria-label="Navegação da viagem"
        className="hidden md:flex items-center gap-1 lg:gap-2 w-full rounded-2xl border border-border/60 bg-secondary/80 p-1.5 shadow-soft"
      >
        {TRIP_NAV_CATEGORIES.map((category) => {
          const Icon = category.icon;
          const isActive = activeCategory.id === category.id;
          const badgeCount = getCategoryBadgeCount(category, counts);

          if (category.directTab) {
            const directTab = category.directTab;
            return (
              <button
                key={category.id}
                type="button"
                onClick={() => onSelectTab(directTab)}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex flex-1 min-w-0 h-10 items-center justify-center gap-1.5 lg:gap-2 rounded-xl px-2.5 lg:px-4 text-xs lg:text-sm font-semibold transition-all cursor-pointer",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1",
                  isActive
                    ? "bg-card text-primary shadow-soft"
                    : "text-muted-foreground hover:text-foreground hover:bg-card/50",
                )}
              >
                <Icon
                  className={cn(
                    "size-4 shrink-0",
                    isActive ? "text-primary" : "text-primary/80",
                  )}
                />
                <span className="truncate">{category.desktopLabel}</span>
                {badgeCount > 0 && (
                  <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary leading-none shrink-0">
                    {badgeCount}
                  </span>
                )}
              </button>
            );
          }

          return (
            <DropdownMenu key={category.id}>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "group flex flex-1 min-w-0 h-10 items-center justify-center gap-1.5 lg:gap-2 rounded-xl px-2.5 lg:px-4 text-xs lg:text-sm font-semibold transition-all cursor-pointer",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1",
                    isActive
                      ? "bg-card text-primary shadow-soft"
                      : "text-muted-foreground hover:text-foreground hover:bg-card/50",
                  )}
                >
                  <Icon
                    className={cn(
                      "size-4 shrink-0",
                      isActive ? "text-primary" : "text-primary/80",
                    )}
                  />
                  <span className="truncate">
                    {category.desktopLabel}
                    {isActive && activeItemMeta && (
                      <span className="hidden xl:inline font-normal text-muted-foreground">
                        {" · "}
                        {activeItemMeta.label}
                      </span>
                    )}
                  </span>
                  {badgeCount > 0 && (
                    <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary leading-none shrink-0">
                      {badgeCount}
                    </span>
                  )}
                  <ChevronDown className="size-3.5 shrink-0 opacity-70 transition-transform duration-200 group-data-[state=open]:rotate-180" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="start"
                sideOffset={8}
                className="w-64 rounded-2xl border border-border/70 bg-card p-1.5 shadow-soft"
              >
                <DropdownMenuLabel className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {category.desktopLabel}
                </DropdownMenuLabel>
                <DropdownMenuSeparator className="my-1 bg-border/60" />
                {(category.items ?? []).map((item) => {
                  const ItemIcon = item.icon;
                  const itemActive = activeTab === item.id;
                  const itemCount = counts[item.id] ?? 0;

                  return (
                    <DropdownMenuItem
                      key={item.id}
                      onSelect={() => onSelectTab(item.id)}
                      className={cn(
                        "flex items-center gap-3 rounded-xl px-2.5 py-2 cursor-pointer transition-colors",
                        "focus:bg-secondary/80 focus:text-foreground",
                        itemActive && "bg-primary/10 text-primary focus:bg-primary/15",
                      )}
                    >
                      <div
                        className={cn(
                          "flex size-8 shrink-0 items-center justify-center rounded-lg",
                          itemActive
                            ? "bg-primary text-primary-foreground"
                            : "bg-secondary text-primary",
                        )}
                      >
                        <ItemIcon className="size-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold leading-tight truncate">
                          {item.label}
                        </p>
                        <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                          {item.description}
                        </p>
                      </div>
                      {itemCount > 0 && (
                        <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[11px] font-semibold text-primary leading-none shrink-0">
                          {itemCount}
                        </span>
                      )}
                      {itemActive && (
                        <Check className="size-4 shrink-0 text-primary" />
                      )}
                    </DropdownMenuItem>
                  );
                })}
              </DropdownMenuContent>
            </DropdownMenu>
          );
        })}
      </nav>

      {/* Breadcrumb contextual discreto no mobile para sub-itens agrupados */}
      {!activeCategory.directTab && activeItemMeta && (
        <div className="md:hidden flex items-center justify-between gap-2 rounded-2xl border border-border/60 bg-card/90 px-3.5 py-2 shadow-xs">
          <div className="flex items-center gap-2 min-w-0">
            <activeItemMeta.icon className="size-4 shrink-0 text-primary" />
            <span className="text-xs text-muted-foreground shrink-0">
              {activeCategory.mobileLabel}
            </span>
            <ChevronRight className="size-3.5 shrink-0 text-muted-foreground/70" />
            <span className="text-sm font-semibold text-foreground truncate">
              {activeItemMeta.label}
            </span>
          </div>
          {(activeCategory.items?.length ?? 0) > 1 && (
            <button
              type="button"
              onClick={() => setMobileSheetCategory(activeCategory)}
              className="text-xs font-semibold text-primary hover:underline shrink-0 px-2 py-1 rounded-lg active:bg-primary/10"
            >
              Trocar
            </button>
          )}
        </div>
      )}

      {/* Bottom Navigation fixa para Mobile com suporte a Safe Area */}
      <nav
        aria-label="Navegação da viagem"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-border/80 bg-card/95 backdrop-blur-md md:hidden pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_20px_-10px_rgba(0,0,0,0.08)]"
      >
        {TRIP_NAV_CATEGORIES.map((category) => {
          const Icon = category.icon;
          const isActive = activeCategory.id === category.id;
          const isSheetOpen = mobileSheetCategory?.id === category.id;
          const badgeCount = getCategoryBadgeCount(category, counts);

          return (
            <button
              key={category.id}
              type="button"
              onClick={() => handleMobileCategoryClick(category)}
              aria-current={isActive ? "page" : undefined}
              aria-expanded={category.items ? isSheetOpen : undefined}
              className={cn(
                "relative flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] leading-tight transition-colors cursor-pointer",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                isActive
                  ? "text-primary font-semibold"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <span
                className={cn(
                  "relative flex h-7 w-11 items-center justify-center rounded-full transition-colors",
                  isActive && "bg-primary/12",
                )}
              >
                <Icon className="size-5 shrink-0" />
                {badgeCount > 0 && (
                  <span
                    aria-label={`${badgeCount} itens`}
                    className="absolute -top-0.5 right-1 flex min-w-[16px] h-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground leading-none"
                  >
                    {badgeCount > 99 ? "99+" : badgeCount}
                  </span>
                )}
              </span>
              <span className="truncate max-w-full whitespace-nowrap">
                {category.mobileLabel}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Painel inferior (Bottom Sheet) para categorias agrupadas no Mobile */}
      <Sheet
        open={!!mobileSheetCategory}
        onOpenChange={(open) => !open && setMobileSheetCategory(null)}
      >
        <SheetContent
          side="bottom"
          className="rounded-t-3xl border-t border-border/70 bg-card px-4 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] max-h-[80dvh] overflow-y-auto"
        >
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-border" />
          <SheetHeader className="text-left pb-3">
            <SheetTitle className="font-display text-lg text-foreground">
              {mobileSheetCategory?.desktopLabel}
            </SheetTitle>
            <SheetDescription className="text-xs text-muted-foreground">
              Escolha uma seção para visualizar ou editar.
            </SheetDescription>
          </SheetHeader>

          <div className="space-y-2">
            {(mobileSheetCategory?.items ?? []).map((item) => {
              const ItemIcon = item.icon;
              const itemActive = activeTab === item.id;
              const itemCount = counts[item.id] ?? 0;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleMobileItemSelect(item.id)}
                  className={cn(
                    "flex w-full min-h-[56px] items-center gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition-all cursor-pointer",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    itemActive
                      ? "border-primary/40 bg-primary/10 text-primary shadow-xs"
                      : "border-border/60 bg-background/60 text-foreground hover:bg-secondary/60",
                  )}
                >
                  <div
                    className={cn(
                      "flex size-10 shrink-0 items-center justify-center rounded-xl",
                      itemActive
                        ? "bg-primary text-primary-foreground"
                        : "bg-secondary text-primary",
                    )}
                  >
                    <ItemIcon className="size-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold leading-snug">
                      {item.label}
                    </p>
                    <p className="text-xs text-muted-foreground truncate">
                      {item.description}
                    </p>
                  </div>
                  {itemCount > 0 && (
                    <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary shrink-0">
                      {itemCount}
                    </span>
                  )}
                  {itemActive ? (
                    <Check className="size-4 shrink-0 text-primary" />
                  ) : (
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground/70" />
                  )}
                </button>
              );
            })}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
