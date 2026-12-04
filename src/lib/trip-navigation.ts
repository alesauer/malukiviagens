import type { LucideIcon } from "lucide-react";
import {
  Bed,
  Briefcase,
  CalendarCheck,
  CheckSquare,
  Compass,
  FileText,
  MoreHorizontal,
  PhoneCall,
  Plane,
  Shield,
  Ticket,
  Utensils,
  WalletCards,
} from "lucide-react";
import { TRANSPORT_KINDS, type ReservationKind } from "@/lib/reservation-fields";

export type TripTabId =
  | "roteiro"
  | "hospedagem"
  | "transporte"
  | "restaurante"
  | "ingresso"
  | "seguro"
  | "gastos"
  | "checklist"
  | "documentos"
  | "emergencia";

export type TripCategoryId =
  | "roteiro"
  | "reservas"
  | "financeiro"
  | "preparacao"
  | "mais";

export type TripNavItem = {
  id: TripTabId;
  label: string;
  description: string;
  icon: LucideIcon;
  reservationKinds?: readonly ReservationKind[];
};

export type TripCategoryConfig = {
  id: TripCategoryId;
  desktopLabel: string;
  mobileLabel: string;
  icon: LucideIcon;
  /** Quando definido, a categoria navega diretamente para esta aba sem abrir submenu. */
  directTab?: TripTabId;
  /** Itens agrupados exibidos em dropdown (desktop/tablet) e painel inferior (mobile). */
  items?: readonly TripNavItem[];
};

export const TRIP_NAV_CATEGORIES: readonly TripCategoryConfig[] = [
  {
    id: "roteiro",
    desktopLabel: "Roteiro",
    mobileLabel: "Roteiro",
    icon: Compass,
    directTab: "roteiro",
  },
  {
    id: "reservas",
    desktopLabel: "Reservas",
    mobileLabel: "Reservas",
    icon: CalendarCheck,
    items: [
      {
        id: "hospedagem",
        label: "Hospedagem",
        description: "Hotéis, casas e check-ins",
        icon: Bed,
        reservationKinds: ["hospedagem"],
      },
      {
        id: "transporte",
        label: "Transporte",
        description: "Voos, ônibus e aluguel de carro",
        icon: Plane,
        reservationKinds: TRANSPORT_KINDS,
      },
      {
        id: "restaurante",
        label: "Restaurantes",
        description: "Reservas e lugares para comer",
        icon: Utensils,
        reservationKinds: ["restaurante"],
      },
      {
        id: "ingresso",
        label: "Ingressos",
        description: "Passeios, museus e atrações",
        icon: Ticket,
        reservationKinds: ["ingresso"],
      },
    ],
  },
  {
    id: "financeiro",
    desktopLabel: "Financeiro",
    mobileLabel: "Gastos",
    icon: WalletCards,
    directTab: "gastos",
  },
  {
    id: "preparacao",
    desktopLabel: "Preparação",
    mobileLabel: "Preparação",
    icon: Briefcase,
    items: [
      {
        id: "checklist",
        label: "Checklist e malas",
        description: "Itens para levar e pendências",
        icon: CheckSquare,
      },
      {
        id: "documentos",
        label: "Documentos",
        description: "Passaportes, vouchers e bilhetes",
        icon: FileText,
      },
      {
        id: "seguro",
        label: "Seguro-viagem",
        description: "Apólices e coberturas",
        icon: Shield,
        reservationKinds: ["seguro"],
      },
    ],
  },
  {
    id: "mais",
    desktopLabel: "Mais",
    mobileLabel: "Mais",
    icon: MoreHorizontal,
    items: [
      {
        id: "emergencia",
        label: "Emergência",
        description: "Contatos úteis e informações rápidas",
        icon: PhoneCall,
      },
    ],
  },
] as const;

const ALL_ITEMS: readonly TripNavItem[] = TRIP_NAV_CATEGORIES.flatMap((cat) =>
  cat.items ? cat.items : [],
);

const VALID_TABS = new Set<TripTabId>([
  "roteiro",
  "hospedagem",
  "transporte",
  "restaurante",
  "ingresso",
  "seguro",
  "gastos",
  "checklist",
  "documentos",
  "emergencia",
]);

export function isValidTripTab(value: unknown): value is TripTabId {
  return typeof value === "string" && VALID_TABS.has(value as TripTabId);
}

export function getCategoryForTab(tab: TripTabId): TripCategoryConfig {
  const found = TRIP_NAV_CATEGORIES.find(
    (cat) => cat.directTab === tab || cat.items?.some((item) => item.id === tab),
  );
  return found ?? TRIP_NAV_CATEGORIES[0]!;
}

export function getTabMeta(tab: TripTabId): TripNavItem | undefined {
  return ALL_ITEMS.find((item) => item.id === tab);
}

export function getCategoryBadgeCount(
  category: TripCategoryConfig,
  counts: Partial<Record<TripTabId, number>>,
): number {
  if (category.directTab) {
    return counts[category.directTab] ?? 0;
  }
  return (category.items ?? []).reduce(
    (sum, item) => sum + (counts[item.id] ?? 0),
    0,
  );
}
