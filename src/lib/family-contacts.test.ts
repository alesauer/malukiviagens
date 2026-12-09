import { describe, expect, it } from "vitest";
import {
  buildFamilyInviteContent,
  filterFamilyContacts,
  findContactByPhone,
  normalizeFamilyContacts,
  normalizePendingInvites,
  pickNextUpcomingTripId,
  type FamilyContact,
} from "./family-contacts";

const SAMPLE_CONTACTS: FamilyContact[] = [
  {
    id: "c1",
    name: "Ana Paula",
    email: "ana@exemplo.com",
    phone: "(11) 99888-7766",
    relationship: "Irmã",
    notes: "",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  },
  {
    id: "c2",
    name: "Carlos Silva",
    email: "carlos@exemplo.com",
    phone: "(21) 98765-4321",
    relationship: "Tio",
    notes: "Rio",
    createdAt: "2026-01-02T00:00:00Z",
    updatedAt: "2026-01-02T00:00:00Z",
  },
];

describe("family-contacts", () => {
  it("normalizes and sorts contacts alphabetically", () => {
    const normalized = normalizeFamilyContacts([SAMPLE_CONTACTS[1], SAMPLE_CONTACTS[0], { invalid: true }]);
    expect(normalized).toHaveLength(2);
    expect(normalized[0].name).toBe("Ana Paula");
    expect(normalized[1].name).toBe("Carlos Silva");
  });

  it("matches contact by phone regardless of mask or country code", () => {
    expect(findContactByPhone(SAMPLE_CONTACTS, "11998887766")?.id).toBe("c1");
    expect(findContactByPhone(SAMPLE_CONTACTS, "+55 21 98765-4321")?.id).toBe("c2");
    expect(findContactByPhone(SAMPLE_CONTACTS, "999990000")).toBeNull();
  });

  it("filters contacts by name, email, relationship or phone digits", () => {
    expect(filterFamilyContacts(SAMPLE_CONTACTS, "irmã")).toHaveLength(1);
    expect(filterFamilyContacts(SAMPLE_CONTACTS, "98765")).toHaveLength(1);
    expect(filterFamilyContacts(SAMPLE_CONTACTS, "carlos@")).toHaveLength(1);
    expect(filterFamilyContacts(SAMPLE_CONTACTS, "")).toHaveLength(2);
  });

  it("builds invite content and mailto URL containing the family invite code", () => {
    const result = buildFamilyInviteContent({
      familyName: "Família Maluki",
      inviteCode: "MLK-1234",
      appUrl: "https://viagens.gooses.cc/",
      recipientName: "Ana",
      recipientEmail: "ana@exemplo.com",
      tripSummary: "Gramado, Orlando 2027",
    });

    expect(result.subject).toContain("Gramado, Orlando 2027");
    expect(result.textBody).toContain("Olá, Ana!");
    expect(result.textBody).toContain("MLK-1234");
    expect(result.textBody).toContain("Gramado, Orlando 2027");
    expect(result.textBody).toContain("https://viagens.gooses.cc/auth?convite=MLK-1234");
    expect(result.textBody).toContain("Aproveite!!");
    expect(result.mailtoUrl).toContain("mailto:ana%40exemplo.com");
  });

  it("normalizes pending invites with email or phone and trip permissions", () => {
    const pending = normalizePendingInvites([
      {
        email: "ANA@Exemplo.com",
        allTripsAccess: false,
        allowedTripIds: ["11111111-1111-1111-1111-111111111111"],
      },
      {
        phone: "(31) 98419-7636",
        allTripsAccess: true,
      },
      { email: "invalido" },
    ]);

    expect(pending).toHaveLength(2);
    expect(pending[0].email).toBe("ana@exemplo.com");
    expect(pending[0].allTripsAccess).toBe(false);
    expect(pending[0].allowedTripIds).toEqual(["11111111-1111-1111-1111-111111111111"]);
    expect(pending[1].phone).toBe("+5531984197636");
  });

  it("picks the next upcoming or active trip for invited users", () => {
    const trips = [
      { id: "past", start_date: "2025-01-01", end_date: "2025-01-10" },
      { id: "later", start_date: "2027-07-01", end_date: "2027-07-15" },
      { id: "next", start_date: "2026-12-20", end_date: "2026-12-28" },
    ];
    expect(pickNextUpcomingTripId(trips, "2026-12-08")).toBe("next");
    expect(pickNextUpcomingTripId([trips[0]], "2026-12-08")).toBe("past");
    expect(pickNextUpcomingTripId([], "2026-12-08")).toBeNull();
  });
});
