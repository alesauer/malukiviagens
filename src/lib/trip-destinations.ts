export interface TripDestinationDraft {
  id: string;
  name: string;
  days: string;
  start_date: string;
  end_date: string;
}

export function createEmptyDestination(defaultStartDate = ""): TripDestinationDraft {
  return {
    id: typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()),
    name: "",
    days: "",
    start_date: defaultStartDate,
    end_date: "",
  };
}

export function addDaysToIso(isoDate: string, days: number): string {
  if (!isoDate || !Number.isFinite(days) || days <= 0) return "";
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return "";
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function diffDaysIso(startIso: string, endIso: string): number | null {
  if (!startIso || !endIso) return null;
  const [sy, sm, sd] = startIso.split("-").map(Number);
  const [ey, em, ed] = endIso.split("-").map(Number);
  if (!sy || !sm || !sd || !ey || !em || !ed) return null;
  const start = Date.UTC(sy, sm - 1, sd);
  const end = Date.UTC(ey, em - 1, ed);
  const diff = Math.round((end - start) / 86400000);
  return diff >= 0 ? diff : null;
}

function formatDateBr(iso: string): string {
  const parts = iso.split("-");
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

/**
 * Junta os nomes dos destinos com " / " para compatibilidade com main_destination e mapa mundial.
 */
export function formatDestinationsSummary(destinations: TripDestinationDraft[]): string {
  return destinations
    .map((d) => d.name.trim())
    .filter(Boolean)
    .join(" / ");
}

/**
 * Formata o bloco legível com os destinos e a permanência de cada um.
 */
export function formatDestinationsStayBlock(destinations: TripDestinationDraft[]): string {
  const valid = destinations.filter((d) => d.name.trim());
  if (valid.length === 0) return "";

  const hasStayInfo = valid.some((d) => d.days.trim() || d.start_date || d.end_date);
  if (valid.length === 1 && !hasStayInfo) return "";

  const lines = ["📍 Destinos e permanência:"];
  valid.forEach((d, idx) => {
    const daysNum = Number(d.days);
    const daysText =
      d.days.trim() && Number.isFinite(daysNum) && daysNum > 0
        ? `${daysNum} ${daysNum === 1 ? "dia" : "dias"}`
        : "";
    const dateText =
      d.start_date && d.end_date
        ? `${formatDateBr(d.start_date)} a ${formatDateBr(d.end_date)}`
        : d.start_date
          ? `a partir de ${formatDateBr(d.start_date)}`
          : "";

    const details = [daysText, dateText ? `(${dateText})` : ""].filter(Boolean).join(" ");
    lines.push(`${idx + 1}. ${d.name.trim()}${details ? ` — ${details}` : ""}`);
  });

  return lines.join("\n");
}

export interface DestinationActivityInsert {
  trip_id: string;
  family_id: string;
  title: string;
  date: string;
  time: string | null;
  location: string;
  notes: string | null;
  estimated_cost: number;
  done: boolean;
}

/**
 * Gera atividades iniciais no roteiro para cada destino que possua data de chegada e/ou saída.
 */
export function buildDestinationItineraryActivities(
  tripId: string,
  familyId: string,
  destinations: TripDestinationDraft[],
): DestinationActivityInsert[] {
  const rows: DestinationActivityInsert[] = [];

  for (const dest of destinations) {
    const name = dest.name.trim();
    if (!name) continue;

    const daysNum = Number(dest.days);
    const stayText =
      dest.days.trim() && Number.isFinite(daysNum) && daysNum > 0
        ? `Permanência prevista: ${daysNum} ${daysNum === 1 ? "dia" : "dias"}`
        : "";

    if (dest.start_date) {
      const departureNote = dest.end_date ? `Saída prevista: ${formatDateBr(dest.end_date)}` : "";
      const notes = [stayText, departureNote].filter(Boolean).join(" · ") || null;
      rows.push({
        trip_id: tripId,
        family_id: familyId,
        title: `Chegada em ${name}`,
        date: dest.start_date,
        time: null,
        location: name,
        notes,
        estimated_cost: 0,
        done: false,
      });
    }

    if (dest.end_date && dest.end_date !== dest.start_date) {
      rows.push({
        trip_id: tripId,
        family_id: familyId,
        title: `Saída de ${name}`,
        date: dest.end_date,
        time: null,
        location: name,
        notes: stayText || null,
        estimated_cost: 0,
        done: false,
      });
    }
  }

  return rows;
}

/**
 * Combina observações do usuário com o resumo de destinos e permanência.
 */
export function buildTripDescriptionWithDestinations(
  userDescription: string,
  destinations: TripDestinationDraft[],
): string {
  const block = formatDestinationsStayBlock(destinations);
  const notes = userDescription.trim();
  if (block && notes) return `${block}\n\n${notes}`;
  return block || notes;
}
