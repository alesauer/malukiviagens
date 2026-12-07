type ReservationFields = {
  title: string;
  placeholder: string;
  provider: string | null;
  code: string | null;
  start: string;
  end: string | null;
  address: string | null;
  tabLabel: string;
  buttonLabel: string;
  modalTitle: string;
  defaultAddToItinerary: boolean;
};

export const RESERVATION_FIELDS = {
  hospedagem: { title: "Hospedagem", placeholder: "Ex.: Pousada Vila do Mar", provider: null, code: null, start: "Check-in", end: "Check-out", address: "Endereço da hospedagem", tabLabel: "Hospedagem", buttonLabel: "Nova hospedagem", modalTitle: "Nova hospedagem", defaultAddToItinerary: false },
  voo: { title: "Voo / trecho", placeholder: "Ex.: São Paulo → Recife · LA 3456", provider: "Companhia aérea", code: "Localizador", start: "Partida", end: "Chegada", address: null, tabLabel: "Voo", buttonLabel: "Novo voo", modalTitle: "Novo voo", defaultAddToItinerary: true },
  onibus: { title: "Trecho", placeholder: "Ex.: São Paulo → Curitiba", provider: "Empresa de transporte", code: "Código do bilhete", start: "Embarque", end: "Chegada", address: "Local de embarque", tabLabel: "Ônibus / trem", buttonLabel: "Novo trecho", modalTitle: "Novo trecho de ônibus / trem", defaultAddToItinerary: true },
  carro: { title: "Veículo", placeholder: "Ex.: SUV compacto", provider: "Locadora", code: "Número da reserva", start: "Retirada", end: "Devolução", address: "Local de retirada", tabLabel: "Aluguel de carro", buttonLabel: "Novo aluguel", modalTitle: "Novo aluguel de carro", defaultAddToItinerary: false },
  restaurante: { title: "Restaurante", placeholder: "Ex.: Restaurante Maré", provider: null, code: null, start: "Data e horário", end: null, address: "Endereço do restaurante", tabLabel: "Restaurante", buttonLabel: "Novo restaurante", modalTitle: "Novo restaurante", defaultAddToItinerary: true },
  ingresso: { title: "Evento / atração", placeholder: "Ex.: Parque aquático", provider: null, code: "Código do ingresso", start: "Data e horário", end: null, address: "Local do evento / atração", tabLabel: "Ingresso", buttonLabel: "Novo ingresso", modalTitle: "Novo ingresso", defaultAddToItinerary: true },
  seguro: { title: "Seguro / plano", placeholder: "Ex.: Seguro familiar internacional", provider: "Seguradora", code: "Número da apólice", start: "Início da cobertura", end: "Fim da cobertura", address: null, tabLabel: "Seguro-viagem", buttonLabel: "Novo seguro", modalTitle: "Novo seguro-viagem", defaultAddToItinerary: false },
} satisfies Record<string, ReservationFields>;

export type ReservationKind = keyof typeof RESERVATION_FIELDS;

export const RESERVATION_KIND_ORDER: ReservationKind[] = [
  "hospedagem",
  "voo",
  "onibus",
  "carro",
  "restaurante",
  "ingresso",
  "seguro",
];

export const TRANSPORT_KINDS: ReservationKind[] = ["voo", "onibus", "carro"];

export const HIDDEN_FROM_ITINERARY_TAG = "[sem-roteiro]";

export function cleanReservationNotes(notes: string | null | undefined): string {
  if (!notes) return "";
  return notes.replaceAll(HIDDEN_FROM_ITINERARY_TAG, "").trim();
}

export function reservationFields(kind: string): ReservationFields {
  return (RESERVATION_FIELDS as Record<string, ReservationFields>)[kind] ?? RESERVATION_FIELDS.hospedagem;
}

export function itineraryReservations<T extends { kind: string; notes?: string | null }>(reservations: T[]): T[] {
  return reservations.filter(
    (reservation) =>
      reservation.kind !== "seguro" &&
      !(reservation.notes && reservation.notes.includes(HIDDEN_FROM_ITINERARY_TAG))
  );
}

// Discard values from fields that are no longer applicable after changing type.
export function applicableReservationValues<T extends { provider: string; confirmation_code: string; ends_at: string; address: string; maps_url: string }>(kind: string, values: T): T {
  const fields = reservationFields(kind);
  return {
    ...values,
    provider: fields.provider ? values.provider : "",
    confirmation_code: fields.code ? values.confirmation_code : "",
    ends_at: fields.end ? values.ends_at : "",
    address: fields.address ? values.address : "",
    maps_url: fields.address ? values.maps_url : "",
  };
}

function splitLocalDatetime(dt: string | undefined): { date: string | null; time: string | null } {
  if (!dt || !dt.includes("T")) return { date: null, time: null };
  const [dPart, tPart] = dt.split("T");
  return {
    date: dPart || null,
    time: tPart ? `${tPart.slice(0, 5)}:00` : null,
  };
}

/** Builds 1 (start) or 2 (start + end when end is on a different day) timeline activities for a reservation. */
export function buildTimelineActivitiesForReservation(params: {
  kind: string;
  title: string;
  starts_at: string;
  ends_at: string;
  provider?: string;
  confirmation_code?: string;
  address?: string;
  cost?: number;
  itineraryDay?: string;
}) {
  const fields = reservationFields(params.kind);
  const start = splitLocalDatetime(params.starts_at);
  const end = splitLocalDatetime(params.ends_at);

  let actDate: string | null = start.date;
  if (params.itineraryDay === "__undated__") {
    actDate = null;
  } else if (params.itineraryDay && params.itineraryDay !== "__from_start__") {
    actDate = params.itineraryDay;
  }

  const noteParts = [
    params.provider?.trim() && fields.provider ? `${fields.provider}: ${params.provider.trim()}` : null,
    params.confirmation_code?.trim() ? `Cód. ${params.confirmation_code.trim()}` : null,
  ].filter(Boolean);
  const notes = noteParts.length ? noteParts.join(" · ") : null;

  const entries = [
    {
      title: params.title.trim(),
      date: actDate,
      time: start.time,
      location: params.address?.trim() || null,
      estimated_cost: params.cost ?? 0,
      notes,
    },
  ];

  const isFromStart = !params.itineraryDay || params.itineraryDay === "__from_start__";
  if (isFromStart && fields.end && end.date && end.date !== actDate) {
    entries.push({
      title: `${params.title.trim()} (${fields.end})`,
      date: end.date,
      time: end.time,
      location: params.address?.trim() || null,
      estimated_cost: 0,
      notes,
    });
  }

  return entries;
}