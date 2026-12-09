import { z } from "zod";
import { normalizeWhatsApp } from "@/lib/phone";

export interface FamilyContact {
  id: string;
  name: string;
  email: string;
  phone: string;
  relationship: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export const FamilyContactSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1, "Informe o nome do contato.").max(120),
  email: z.string().trim().email("Informe um e-mail válido.").or(z.literal("")).default(""),
  phone: z.string().trim().max(40).default(""),
  relationship: z.string().trim().max(60).default(""),
  notes: z.string().trim().max(300).default(""),
  createdAt: z.string().default(() => new Date().toISOString()),
  updatedAt: z.string().default(() => new Date().toISOString()),
});

export const FamilyContactsListSchema = z.array(FamilyContactSchema);

export interface PendingFamilyInvite {
  email?: string;
  phone?: string;
  allTripsAccess: boolean;
  allowedTripIds: string[];
  createdAt: string;
}

export const PendingFamilyInviteSchema = z.object({
  email: z.string().trim().email().optional().or(z.literal("")),
  phone: z.string().trim().optional().default(""),
  allTripsAccess: z.boolean().default(true),
  allowedTripIds: z.array(z.string().uuid()).default([]),
  createdAt: z.string().default(() => new Date().toISOString()),
});

export function normalizePendingInvites(raw: unknown): PendingFamilyInvite[] {
  if (!Array.isArray(raw)) return [];
  const out: PendingFamilyInvite[] = [];
  for (const item of raw) {
    const parsed = PendingFamilyInviteSchema.safeParse(item);
    if (parsed.success && (parsed.data.email || parsed.data.phone)) {
      out.push({
        ...parsed.data,
        email: parsed.data.email ? parsed.data.email.toLowerCase() : undefined,
        phone: parsed.data.phone ? normalizeWhatsApp(parsed.data.phone) : undefined,
      });
    }
  }
  return out;
}

/**
 * Lê e normaliza a agenda de contatos salva em families.notification_settings.contacts.
 */
export function normalizeFamilyContacts(raw: unknown): FamilyContact[] {
  if (!Array.isArray(raw)) return [];
  const result: FamilyContact[] = [];
  for (const item of raw) {
    const parsed = FamilyContactSchema.safeParse(item);
    if (parsed.success) {
      result.push(parsed.data);
    }
  }
  return result.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

/**
 * Encontra um contato pelo número de celular (comparando dígitos normalizados).
 */
export function findContactByPhone(
  contacts: FamilyContact[],
  rawPhone: string,
): FamilyContact | null {
  const target = normalizeWhatsApp(rawPhone);
  if (target.length < 8) return null;
  return (
    contacts.find((c) => {
      const normalized = normalizeWhatsApp(c.phone);
      return normalized.length >= 8 && (normalized === target || normalized.endsWith(target) || target.endsWith(normalized));
    }) ?? null
  );
}

/**
 * Filtra contatos por nome, e-mail, celular ou parentesco.
 */
export function filterFamilyContacts(contacts: FamilyContact[], query: string): FamilyContact[] {
  const q = query.trim().toLowerCase();
  if (!q) return contacts;
  const digits = q.replace(/\D/g, "");
  return contacts.filter((c) => {
    if (
      c.name.toLowerCase().includes(q) ||
      c.email.toLowerCase().includes(q) ||
      c.relationship.toLowerCase().includes(q)
    ) {
      return true;
    }
    if (digits.length >= 3 && c.phone.replace(/\D/g, "").includes(digits)) {
      return true;
    }
    return false;
  });
}

/**
 * Monta assunto, corpo de e-mail e link mailto para convite com código da família.
 */
export function buildFamilyInviteContent({
  familyName,
  inviteCode,
  appUrl,
  recipientName,
  recipientEmail,
  tripSummary,
}: {
  familyName: string;
  inviteCode: string;
  appUrl: string;
  recipientName?: string;
  recipientEmail?: string;
  tripSummary?: string;
}) {
  const cleanUrl = appUrl.replace(/\/+$/, "");
  const inviteLink = `${cleanUrl}/auth?convite=${encodeURIComponent(inviteCode)}`;
  const greeting = recipientName?.trim() ? `Olá, ${recipientName.trim()}!` : "Olá!";
  const hasSpecificTrip =
    Boolean(tripSummary?.trim()) && tripSummary?.trim() !== "Todas as viagens da família";
  const tripName = hasSpecificTrip ? tripSummary!.trim() : familyName;
  const subject = `Convite para a viagem ${tripName} no Maluki Viagens`;
  const lines = [
    greeting,
    "",
    `Você foi convidado(a) para participar da viagem ${tripName} no Maluki Viagens.`,
    "",
    `Acesse: ${inviteLink}`,
    `Código: ${inviteCode}`,
    "",
    "Ao criar sua conta (ou entrar), use o link ou informe o código acima para ter acesso às viagens da família.",
    `A partir de agora você receberá tudo sobre a viagem ${tripName} pelo WhatsApp.`,
    "Aproveite!!",
  ];

  const textBody = lines.join("\n");
  const to = recipientEmail?.trim() ? encodeURIComponent(recipientEmail.trim()) : "";
  const mailtoUrl = `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(textBody)}`;
  return { subject, textBody, mailtoUrl };
}

/**
 * Seleciona a próxima viagem à vista (em andamento ou futura mais próxima).
 * Se todas estiverem no passado, retorna a mais recente.
 */
export function pickNextUpcomingTripId(
  trips: Array<{ id: string; start_date?: string | null; end_date?: string | null }>,
  todayIso = new Date().toISOString().slice(0, 10),
): string | null {
  if (!trips || trips.length === 0) return null;
  const sorted = [...trips].sort((a, b) =>
    (a.start_date || "9999-12-31").localeCompare(b.start_date || "9999-12-31"),
  );
  const upcoming = sorted.find((t) => {
    const endOrStart = t.end_date || t.start_date;
    return !endOrStart || endOrStart >= todayIso;
  });
  return upcoming ? upcoming.id : sorted[sorted.length - 1].id;
}
