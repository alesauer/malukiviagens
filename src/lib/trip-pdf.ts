import type { Row } from "@/lib/trip-data";
import { CATEGORIES, fmtDate, fmtLongDay, tripDays, tripLength } from "@/lib/format";
import {
  getActivityMapsUrl,
  getActivityOrder,
  getActivitySiteUrl,
  normalizeExternalUrl,
} from "@/lib/itinerary-order";
import {
  cleanReservationNotes,
  itineraryReservations,
  reservationFields,
} from "@/lib/reservation-fields";

export interface TripPdfRecipient {
  name: string;
  phone?: string | null | undefined;
  email?: string | null | undefined;
}

export interface TripPdfData {
  trip: {
    id: string;
    title: string;
    main_destination: string | null;
    start_date: string;
    end_date: string;
    category: string;
    status: string;
    budget: number;
    description: string | null;
    photos_url: string | null;
  };
  familyName?: string | undefined;
  coverUrl?: string | null | undefined;
  recipients: TripPdfRecipient[];
  activities: Row<"activities">[];
  reservations: Row<"reservations">[];
  documents: Row<"documents">[];
  emergencyContacts: Row<"emergency_contacts">[];
}

export interface DayTimelineEntry {
  time: string;
  source: "reserva" | "atividade";
  kindLabel: string;
  title: string;
  location: string;
  details: string;
  linkUrl: string | null;
  linkLabel: string;
  doneOrPaid: boolean;
}

export interface DayTimelineSection {
  dayNumber: number;
  date: string;
  heading: string;
  entries: DayTimelineEntry[];
}

const INTERNAL_TAG_RE =
  /\[(?:ord|ref|maps|doc|site|sem-roteiro|id|tag|kind|day|status|source|hidden)(?::[^\]]*)?\]/gi;

export function extractAccessLink(
  explicitUrl?: string | null,
  notes?: string | null
): { url: string; label: string } | null {
  const candidates: Array<string | null | undefined> = [explicitUrl];
  if (notes) {
    const siteUrl = getActivitySiteUrl(notes);
    if (siteUrl) candidates.push(siteUrl);
    const mapsUrl = getActivityMapsUrl(notes);
    if (mapsUrl) candidates.push(mapsUrl);
    const rawUrlMatches = notes.match(/https?:\/\/[^\s\]\)]+/gi);
    if (rawUrlMatches) {
      for (const rawMatch of rawUrlMatches) {
        candidates.push(rawMatch);
      }
    }
  }

  for (const raw of candidates) {
    const url = normalizeExternalUrl(raw);
    if (!url || !/^https?:\/\//i.test(url)) continue;
    const isMaps = /(maps\.google\.|google\.[^/]+\/maps|maps\.app\.goo\.gl|goo\.gl\/maps)/i.test(url);
    if (isMaps) {
      return { url, label: "Abrir mapa" };
    }
    const compact = url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "");
    const label = compact.length <= 22 ? compact : "Abrir link";
    return { url, label };
  }
  return null;
}

/**
 * Remove emojis, tags internas ([ord:N], [ref:...], [site:...], [maps:...], [doc:...], etc.)
 * e símbolos fora da faixa Latin-1/Latin Extended-A que a fonte padrão do PDF (Helvetica)
 * não consegue renderizar corretamente.
 */
export function sanitizePdfText(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .replace(INTERNAL_TAG_RE, "")
    .replace(/\p{Extended_Pictographic}|\p{Regional_Indicator}/gu, "")
    .replace(/[\uFE00-\uFE0F\u200D]/g, "")
    .replace(/→/g, "->")
    .replace(/–|—/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

function localDayFromIso(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function localTimeFromIso(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

function fmtIsoDateTime(iso: string | null | undefined): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  return `${d.toLocaleDateString("pt-BR")} ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
}

/**
 * Organiza cronologicamente o roteiro dia a dia juntando reservas elegíveis e atividades.
 */
export function buildDayByDayItinerary(params: {
  startDate: string;
  endDate: string;
  activities: Row<"activities">[];
  reservations: Row<"reservations">[];
}): {
  days: DayTimelineSection[];
  undatedActivities: Row<"activities">[];
} {
  const daysList = tripDays(params.startDate, params.endDate);
  const eligibleRes = itineraryReservations(params.reservations);

  const days: DayTimelineSection[] = daysList.map((day, idx) => {
    const entriesWithOrder: Array<{ entry: DayTimelineEntry; order: number | null }> = [];

    for (const r of eligibleRes) {
      if (localDayFromIso(r.starts_at) !== day) continue;
      const fields = reservationFields(r.kind);
      const time = localTimeFromIso(r.starts_at) || "--:--";
      const detailParts = [
        r.provider ? `${fields.provider ?? "Fornecedor"}: ${r.provider}` : null,
        r.confirmation_code ? `Cod. ${r.confirmation_code}` : null,
        cleanReservationNotes(r.notes) || null,
      ].filter(Boolean);

      const link = extractAccessLink(r.maps_url, r.notes);

      entriesWithOrder.push({
        order: null,
        entry: {
          time,
          source: "reserva",
          kindLabel: fields.tabLabel,
          title: sanitizePdfText(r.title),
          location: sanitizePdfText(r.address) || "-",
          details: sanitizePdfText(detailParts.join(" · ")) || "-",
          linkUrl: link?.url ?? null,
          linkLabel: link?.label ?? "-",
          doneOrPaid: Boolean(r.paid),
        },
      });
    }

    for (const a of params.activities) {
      if (a.date !== day) continue;
      const link = extractAccessLink(null, a.notes);
      entriesWithOrder.push({
        order: getActivityOrder(a.notes),
        entry: {
          time: a.time ? a.time.slice(0, 5) : "--:--",
          source: "atividade",
          kindLabel: "Atividade",
          title: sanitizePdfText(a.title),
          location: sanitizePdfText(a.location) || "-",
          details: sanitizePdfText(a.notes) || "-",
          linkUrl: link?.url ?? null,
          linkLabel: link?.label ?? "-",
          doneOrPaid: Boolean(a.done),
        },
      });
    }

    entriesWithOrder.sort((a, b) => {
      if (a.order !== null && b.order !== null && a.order !== b.order) {
        return a.order - b.order;
      }
      if (a.order !== null && b.order === null) return -1;
      if (a.order === null && b.order !== null) return 1;
      const ta = a.entry.time === "--:--" ? "99:99" : a.entry.time;
      const tb = b.entry.time === "--:--" ? "99:99" : b.entry.time;
      return ta.localeCompare(tb);
    });

    const entries = entriesWithOrder.map((item) => item.entry);

    return {
      dayNumber: idx + 1,
      date: day,
      heading: sanitizePdfText(`Dia ${idx + 1} - ${fmtLongDay(day)}`),
      entries,
    };
  });

  const undatedActivities = params.activities.filter(
    (a) => !a.date || !daysList.includes(a.date)
  );

  return { days, undatedActivities };
}

export function partitionReservationsForPdf(reservations: Row<"reservations">[]): {
  confirmed: Row<"reservations">[];
  suggestions: Row<"reservations">[];
} {
  const confirmed: Row<"reservations">[] = [];
  const suggestions: Row<"reservations">[] = [];

  for (const r of reservations) {
    if (r.paid || Boolean(r.confirmation_code?.trim())) {
      confirmed.push(r);
    } else {
      suggestions.push(r);
    }
  }

  return { confirmed, suggestions };
}

async function loadImageAsDataUrl(url: string): Promise<{ dataUrl: string; format: "JPEG" | "PNG" } | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob.type.startsWith("image/")) return null;

    // Normaliza via canvas para JPEG (suporta WEBP/PNG/JPG de forma uniforme no jsPDF)
    if (typeof createImageBitmap === "function" && typeof document !== "undefined") {
      try {
        const bitmap = await createImageBitmap(blob);
        const maxW = 1000;
        const scale = bitmap.width > maxW ? maxW / bitmap.width : 1;
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          bitmap.close?.();
          return { dataUrl: canvas.toDataURL("image/jpeg", 0.82), format: "JPEG" };
        }
        bitmap.close?.();
      } catch {
        // Fallback para FileReader abaixo
      }
    }

    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("Erro ao ler imagem"));
      reader.readAsDataURL(blob);
    });
    const format: "JPEG" | "PNG" = blob.type.includes("png") ? "PNG" : "JPEG";
    return { dataUrl, format };
  } catch {
    return null;
  }
}

export function buildPdfFileName(title: string): string {
  const slug = sanitizePdfText(title)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `roteiro-${slug || "viagem"}.pdf`;
}

/**
 * Gera e faz o download de um roteiro completo em PDF no padrão de softwares de viagem.
 */
export async function generateTripItineraryPdf(data: TripPdfData): Promise<string> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  // Paleta editorial de viagem
  const BRAND_DARK: [number, number, number] = [15, 76, 92]; // #0F4C5C
  const BRAND_ACCENT: [number, number, number] = [217, 119, 6]; // #D97706
  const TEXT_DARK: [number, number, number] = [30, 41, 59]; // #1E293B
  const TEXT_MUTED: [number, number, number] = [100, 116, 139]; // #64748B
  const BG_SOFT: [number, number, number] = [248, 250, 252]; // #F8FAFC
  const BORDER_LIGHT: [number, number, number] = [226, 232, 240]; // #E2E8F0

  const tripTitle = sanitizePdfText(data.trip.title) || "Viagem em Família";
  const destLabel = sanitizePdfText(data.trip.main_destination) || "Destino a definir";
  const categoryLabel = sanitizePdfText(CATEGORIES[data.trip.category] ?? data.trip.category);
  const daysTotal = tripLength(data.trip.start_date, data.trip.end_date);
  const periodLabel = `${fmtDate(data.trip.start_date)} ate ${fmtDate(data.trip.end_date, {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })} (${daysTotal} ${daysTotal === 1 ? "dia" : "dias"})`;

  let y = 0;

  // -------------------------------------------------------------------------
  // 1. Cabeçalho / Capa Editorial
  // -------------------------------------------------------------------------
  const headerH = 54;
  doc.setFillColor(...BRAND_DARK);
  doc.rect(0, 0, pageWidth, headerH, "F");

  // Faixa de destaque inferior no banner
  doc.setFillColor(...BRAND_ACCENT);
  doc.rect(0, headerH - 2, pageWidth, 2, "F");

  let textMaxW = contentWidth;
  if (data.coverUrl) {
    const coverImg = await loadImageAsDataUrl(data.coverUrl);
    if (coverImg) {
      const imgW = 54;
      const imgH = 36;
      const imgX = pageWidth - margin - imgW;
      const imgY = 8;
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(imgX - 0.8, imgY - 0.8, imgW + 1.6, imgH + 1.6, 2, 2, "F");
      doc.addImage(coverImg.dataUrl, coverImg.format, imgX, imgY, imgW, imgH, undefined, "FAST");
      textMaxW = contentWidth - imgW - 8;
    }
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  const brandLine = sanitizePdfText(
    `MALUKI VIAGENS  |  ${data.familyName ? data.familyName.toUpperCase() : "ROTEIRO DA FAMILIA"}  |  ${categoryLabel.toUpperCase()}`
  );
  doc.text(brandLine, margin, 12);

  doc.setFontSize(19);
  const titleLines = doc.splitTextToSize(tripTitle, textMaxW) as string[];
  doc.text(titleLines.slice(0, 2), margin, 22);

  const afterTitleY = 22 + Math.min(2, titleLines.length) * 7.5;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(226, 232, 240);
  doc.text(`Destino: ${destLabel}`, margin, afterTitleY);
  doc.text(`Periodo: ${sanitizePdfText(periodLabel)}`, margin, afterTitleY + 5.5);

  y = headerH + 8;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 18) {
      doc.addPage();
      y = 16;
    }
  };

  const drawSectionHeader = (title: string, subtitle?: string) => {
    ensureSpace(26);
    doc.setFillColor(...BRAND_DARK);
    doc.roundedRect(margin, y, 2.8, 6.4, 0.8, 0.8, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12.5);
    doc.setTextColor(...BRAND_DARK);
    doc.text(sanitizePdfText(title), margin + 5.5, y + 4.9);
    y += 7.2;
    if (subtitle) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.setTextColor(...TEXT_MUTED);
      doc.text(sanitizePdfText(subtitle), margin + 5.5, y + 2);
      y += 5;
    }
    doc.setDrawColor(...BORDER_LIGHT);
    doc.line(margin, y, pageWidth - margin, y);
    y += 4.5;
  };

  const attachCellLink = (
    hookData: {
      section: string;
      column: { index: number };
      row: { index: number };
      cell: { x: number; y: number; width: number; height: number; text: string[] };
    },
    targetCol: number,
    url: string | null | undefined
  ) => {
    if (hookData.section !== "body" || hookData.column.index !== targetCol || !url) return;
    doc.link(hookData.cell.x, hookData.cell.y, hookData.cell.width, hookData.cell.height, { url });
    const lineCount = Math.max(1, hookData.cell.text.length);
    if (lineCount === 1 && hookData.cell.text[0] && hookData.cell.text[0] !== "-") {
      const textWidth = Math.min(hookData.cell.width - 4, doc.getTextWidth(hookData.cell.text[0]));
      const startX = hookData.cell.x + (hookData.cell.width - textWidth) / 2;
      const lineY = hookData.cell.y + hookData.cell.height / 2 + 1.8;
      doc.setDrawColor(...BRAND_DARK);
      doc.setLineWidth(0.2);
      doc.line(startX, lineY, startX + textWidth, lineY);
    }
  };

  // -------------------------------------------------------------------------
  // 2. Resumo Executivo (KPIs + Viajantes + Observações)
  // -------------------------------------------------------------------------
  const kpis = [
    { label: "DURACAO", value: `${daysTotal} ${daysTotal === 1 ? "dia" : "dias"}` },
    { label: "RESERVAS", value: String(data.reservations.length) },
    { label: "ATIVIDADES", value: String(data.activities.length) },
  ];

  const cardGap = 3;
  const cols = 3;
  const cardW = (contentWidth - cardGap * (cols - 1)) / cols;
  const cardH = 14;

  for (let i = 0; i < kpis.length; i++) {
    const row = Math.floor(i / cols);
    const col = i % cols;
    const cx = margin + col * (cardW + cardGap);
    const cy = y + row * (cardH + cardGap);

    doc.setFillColor(...BG_SOFT);
    doc.setDrawColor(...BORDER_LIGHT);
    doc.roundedRect(cx, cy, cardW, cardH, 2, 2, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7);
    doc.setTextColor(...TEXT_MUTED);
    doc.text(kpis[i]!.label, cx + 3, cy + 5);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.setTextColor(...TEXT_DARK);
    doc.text(sanitizePdfText(kpis[i]!.value), cx + 3, cy + 11);
  }

  y += Math.ceil(kpis.length / cols) * (cardH + cardGap) + 3;

  // Viajantes e informações gerais
  const photosLink = extractAccessLink(data.trip.photos_url, null);
  if (data.recipients.length > 0 || data.trip.description || photosLink) {
    const infoRows: string[][] = [];
    let albumRowIdx = -1;
    if (data.recipients.length > 0) {
      const names = data.recipients
        .map((r) => (r.phone ? `${r.name} (${r.phone})` : r.name))
        .join(", ");
      infoRows.push(["Viajantes", sanitizePdfText(names)]);
    }
    if (data.trip.description?.trim()) {
      infoRows.push(["Observacoes", sanitizePdfText(data.trip.description)]);
    }
    if (photosLink) {
      albumRowIdx = infoRows.length;
      infoRows.push(["Album de fotos", photosLink.label]);
    }

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      theme: "plain",
      styles: { fontSize: 8.5, cellPadding: 2.2, textColor: TEXT_DARK, overflow: "linebreak" },
      columnStyles: {
        0: { fontStyle: "bold", cellWidth: 32, textColor: BRAND_DARK },
        1: { cellWidth: contentWidth - 32 },
      },
      body: infoRows,
      didParseCell: (hookData) => {
        if (hookData.section === "body" && hookData.row.index === albumRowIdx && hookData.column.index === 1) {
          hookData.cell.styles.textColor = BRAND_DARK;
          hookData.cell.styles.fontStyle = "bold";
        }
      },
      didDrawCell: (hookData) => {
        if (hookData.section === "body" && hookData.row.index === albumRowIdx && hookData.column.index === 1 && photosLink) {
          doc.link(hookData.cell.x, hookData.cell.y, hookData.cell.width, hookData.cell.height, {
            url: photosLink.url,
          });
        }
      },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
  }

  // -------------------------------------------------------------------------
  // 3. Roteiro Cronológico Dia a Dia
  // -------------------------------------------------------------------------
  const { days, undatedActivities } = buildDayByDayItinerary({
    startDate: data.trip.start_date,
    endDate: data.trip.end_date,
    activities: data.activities,
    reservations: data.reservations,
  });

  drawSectionHeader(
    "Roteiro Dia a Dia",
    "Programacao cronologica combinando reservas (voos, transportes, hospedagens, passeios) e atividades"
  );

  for (const day of days) {
    ensureSpace(day.entries.length > 0 ? 28 : 18);

    doc.setFillColor(236, 245, 248);
    doc.setDrawColor(...BORDER_LIGHT);
    doc.roundedRect(margin, y, contentWidth, 8, 1.5, 1.5, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(...BRAND_DARK);
    doc.text(day.heading, margin + 3.5, y + 5.4);

    const countLabel =
      day.entries.length === 0
        ? "Dia livre"
        : `${day.entries.length} ${day.entries.length === 1 ? "item" : "itens"}`;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...TEXT_MUTED);
    doc.text(countLabel, pageWidth - margin - 3.5, y + 5.3, { align: "right" });
    y += 9.5;

    if (day.entries.length === 0) {
      doc.setFont("helvetica", "italic");
      doc.setFontSize(8.5);
      doc.setTextColor(...TEXT_MUTED);
      doc.text("Dia livre / nenhuma atividade ou reserva programada.", margin + 3.5, y + 2);
      y += 7;
      continue;
    }

    const dayLinks = day.entries.map((entry) => entry.linkUrl);
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      tableWidth: contentWidth,
      rowPageBreak: "avoid",
      head: [["Hora", "Tipo", "Atividade / Reserva", "Local", "Detalhes", "Link"]],
      body: day.entries.map((entry) => [
        entry.time,
        entry.kindLabel,
        entry.title,
        entry.location,
        entry.details,
        entry.linkLabel,
      ]),
      styles: {
        fontSize: 8,
        cellPadding: { top: 2.5, right: 2.2, bottom: 2.5, left: 2.2 },
        textColor: TEXT_DARK,
        overflow: "linebreak",
        lineColor: BORDER_LIGHT,
        lineWidth: 0.1,
      },
      headStyles: {
        fillColor: BRAND_DARK,
        textColor: [255, 255, 255],
        fontStyle: "bold",
        fontSize: 7.5,
      },
      alternateRowStyles: { fillColor: BG_SOFT },
      columnStyles: {
        0: { cellWidth: 14, halign: "center", fontStyle: "bold" },
        1: { cellWidth: 24 },
        2: { cellWidth: 42, fontStyle: "bold" },
        3: { cellWidth: 32 },
        4: { cellWidth: 44 },
        5: { cellWidth: 26, halign: "center", textColor: BRAND_DARK, fontStyle: "bold" },
      },
      didDrawCell: (hookData) => {
        attachCellLink(hookData, 5, dayLinks[hookData.row.index]);
      },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;
  }

  if (undatedActivities.length > 0) {
    drawSectionHeader("Ideias e Passeios Sem Data Definida");
    const undatedItems = undatedActivities.map((a) => {
      const link = extractAccessLink(null, a.notes);
      return {
        row: [
          sanitizePdfText(a.title),
          sanitizePdfText(a.location) || "-",
          sanitizePdfText(a.notes) || "-",
          link?.label ?? "-",
          a.done ? "Concluida" : "Pendente",
        ],
        url: link?.url ?? null,
      };
    });

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      tableWidth: contentWidth,
      rowPageBreak: "avoid",
      head: [["Atividade", "Local", "Observacoes", "Link", "Status"]],
      body: undatedItems.map((i) => i.row),
      styles: {
        fontSize: 8,
        cellPadding: { top: 2.5, right: 2.2, bottom: 2.5, left: 2.2 },
        textColor: TEXT_DARK,
        overflow: "linebreak",
        lineColor: BORDER_LIGHT,
        lineWidth: 0.1,
      },
      headStyles: { fillColor: BRAND_DARK, textColor: [255, 255, 255], fontSize: 7.5 },
      alternateRowStyles: { fillColor: BG_SOFT },
      columnStyles: {
        0: { cellWidth: 40, fontStyle: "bold" },
        1: { cellWidth: 36 },
        2: { cellWidth: 58 },
        3: { cellWidth: 28, halign: "center", textColor: BRAND_DARK, fontStyle: "bold" },
        4: { cellWidth: 20, halign: "center" },
      },
      didDrawCell: (hookData) => {
        attachCellLink(hookData, 3, undatedItems[hookData.row.index]?.url);
      },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
  }

  // -------------------------------------------------------------------------
  // 4. Reservas Confirmadas e Sugestoes de Passeio e Restaurantes
  // -------------------------------------------------------------------------
  const { confirmed: confirmedReservations, suggestions: pendingSuggestions } =
    partitionReservationsForPdf(data.reservations);

  if (confirmedReservations.length > 0) {
    drawSectionHeader(
      "Reservas Confirmadas",
      "Voos, transportes, hospedagens, ingressos e seguro-viagem confirmados"
    );

    const reservationItems = confirmedReservations.map((r) => {
      const fields = reservationFields(r.kind);
      const titleBlock = [
        sanitizePdfText(r.title),
        r.provider ? sanitizePdfText(r.provider) : null,
      ]
        .filter(Boolean)
        .join("\n");

      const dateBlock = [
        r.starts_at ? `${fields.start}: ${fmtIsoDateTime(r.starts_at)}` : null,
        r.ends_at && fields.end ? `${fields.end}: ${fmtIsoDateTime(r.ends_at)}` : null,
      ]
        .filter(Boolean)
        .join("\n");

      const cleanNotes = cleanReservationNotes(r.notes);
      const notesBlock = [sanitizePdfText(r.address), sanitizePdfText(cleanNotes)]
        .filter(Boolean)
        .join("\n");

      const link = extractAccessLink(r.maps_url, r.notes);

      return {
        row: [
          fields.tabLabel,
          titleBlock || "-",
          sanitizePdfText(r.confirmation_code) || "-",
          dateBlock || "-",
          notesBlock || "-",
          link?.label ?? "-",
        ],
        url: link?.url ?? null,
      };
    });

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      tableWidth: contentWidth,
      rowPageBreak: "avoid",
      head: [["Tipo", "Titulo / Fornecedor", "Codigo", "Inicio / Fim", "Endereco / Notas", "Link"]],
      body: reservationItems.map((i) => i.row),
      styles: {
        fontSize: 7.8,
        cellPadding: { top: 2.5, right: 2.2, bottom: 2.5, left: 2.2 },
        textColor: TEXT_DARK,
        overflow: "linebreak",
        lineColor: BORDER_LIGHT,
        lineWidth: 0.1,
      },
      headStyles: { fillColor: BRAND_DARK, textColor: [255, 255, 255], fontSize: 7.5 },
      alternateRowStyles: { fillColor: BG_SOFT },
      columnStyles: {
        0: { cellWidth: 22, fontStyle: "bold" },
        1: { cellWidth: 36 },
        2: { cellWidth: 21 },
        3: { cellWidth: 37 },
        4: { cellWidth: 40 },
        5: { cellWidth: 26, halign: "center", textColor: BRAND_DARK, fontStyle: "bold" },
      },
      didDrawCell: (hookData) => {
        attachCellLink(hookData, 5, reservationItems[hookData.row.index]?.url);
      },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
  }

  if (pendingSuggestions.length > 0) {
    drawSectionHeader(
      "Sugestoes de Passeio e Restaurantes",
      "Locais, restaurantes e passeios ainda nao confirmados para aproveitar na viagem"
    );

    const suggestionItems = pendingSuggestions.map((r) => {
      const fields = reservationFields(r.kind);
      const titleBlock = [
        sanitizePdfText(r.title),
        r.provider ? sanitizePdfText(r.provider) : null,
      ]
        .filter(Boolean)
        .join("\n");

      const dateBlock = [
        r.starts_at ? `${fields.start}: ${fmtIsoDateTime(r.starts_at)}` : null,
        r.ends_at && fields.end ? `${fields.end}: ${fmtIsoDateTime(r.ends_at)}` : null,
      ]
        .filter(Boolean)
        .join("\n");

      const cleanNotes = cleanReservationNotes(r.notes);
      const notesBlock = [sanitizePdfText(r.address), sanitizePdfText(cleanNotes)]
        .filter(Boolean)
        .join("\n");

      const link = extractAccessLink(r.maps_url, r.notes);

      return {
        row: [
          fields.tabLabel,
          titleBlock || "-",
          dateBlock || "-",
          notesBlock || "-",
          link?.label ?? "-",
        ],
        url: link?.url ?? null,
      };
    });

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      tableWidth: contentWidth,
      rowPageBreak: "avoid",
      head: [["Tipo", "Nome / Local", "Data / Horario", "Endereco / Notas", "Link"]],
      body: suggestionItems.map((i) => i.row),
      styles: {
        fontSize: 7.8,
        cellPadding: { top: 2.5, right: 2.2, bottom: 2.5, left: 2.2 },
        textColor: TEXT_DARK,
        overflow: "linebreak",
        lineColor: BORDER_LIGHT,
        lineWidth: 0.1,
      },
      headStyles: { fillColor: BRAND_ACCENT, textColor: [255, 255, 255], fontSize: 7.5 },
      alternateRowStyles: { fillColor: BG_SOFT },
      columnStyles: {
        0: { cellWidth: 24, fontStyle: "bold" },
        1: { cellWidth: 44, fontStyle: "bold" },
        2: { cellWidth: 36 },
        3: { cellWidth: 52 },
        4: { cellWidth: 26, halign: "center", textColor: BRAND_DARK, fontStyle: "bold" },
      },
      didDrawCell: (hookData) => {
        attachCellLink(hookData, 4, suggestionItems[hookData.row.index]?.url);
      },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
  }

  // -------------------------------------------------------------------------
  // 5. Documentos Anexados
  // -------------------------------------------------------------------------
  if (data.documents.length > 0) {
    drawSectionHeader("Documentos da Viagem");
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      tableWidth: contentWidth,
      head: [["Documento", "Tipo", "Arquivo", "Enviado em"]],
      body: data.documents.map((d) => [
        sanitizePdfText(d.title),
        sanitizePdfText(d.kind),
        sanitizePdfText(d.file_name),
        d.created_at ? fmtDate(d.created_at.slice(0, 10), { day: "2-digit", month: "2-digit", year: "numeric" }) : "-",
      ]),
      styles: { fontSize: 8, cellPadding: 2.1, textColor: TEXT_DARK, overflow: "linebreak" },
      headStyles: { fillColor: BRAND_DARK, textColor: [255, 255, 255], fontSize: 7.5 },
      alternateRowStyles: { fillColor: BG_SOFT },
      columnStyles: {
        0: { cellWidth: 54, fontStyle: "bold" },
        1: { cellWidth: 28 },
        2: { cellWidth: 74 },
        3: { cellWidth: 26, halign: "center" },
      },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
  }

  // -------------------------------------------------------------------------
  // 8. Contatos de Emergência
  // -------------------------------------------------------------------------
  if (data.emergencyContacts.length > 0) {
    drawSectionHeader("Contatos de Emergencia", "Informacoes uteis para consulta offline durante a viagem");
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      tableWidth: contentWidth,
      head: [["Nome", "Telefone", "Observacoes"]],
      body: data.emergencyContacts.map((c) => [
        sanitizePdfText(c.name),
        sanitizePdfText(c.phone),
        sanitizePdfText(c.notes) || "-",
      ]),
      styles: { fontSize: 8.5, cellPadding: 2.3, textColor: TEXT_DARK, overflow: "linebreak" },
      headStyles: { fillColor: [185, 28, 28], textColor: [255, 255, 255], fontSize: 7.5 },
      alternateRowStyles: { fillColor: BG_SOFT },
      columnStyles: {
        0: { cellWidth: 54, fontStyle: "bold" },
        1: { cellWidth: 42 },
        2: { cellWidth: 86 },
      },
    });
  }

  // -------------------------------------------------------------------------
  // 9. Rodapé em todas as páginas (Pagina X de Y)
  // -------------------------------------------------------------------------
  const totalPages = doc.getNumberOfPages();
  const generatedAt = new Date().toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...BORDER_LIGHT);
    doc.line(margin, pageHeight - 12, pageWidth - margin, pageHeight - 12);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(...TEXT_MUTED);
    doc.text(
      `${tripTitle}  ·  Maluki Viagens  ·  Gerado em ${generatedAt}`,
      margin,
      pageHeight - 7.5
    );
    doc.text(`Pagina ${p} de ${totalPages}`, pageWidth - margin, pageHeight - 7.5, {
      align: "right",
    });
  }

  const fileName = buildPdfFileName(data.trip.title);
  doc.save(fileName);
  return fileName;
}
