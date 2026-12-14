import crypto from "node:crypto";

function getSigningSecret(): string {
  return (
    process.env["JWT_SECRET"] ||
    process.env["SUPABASE_SERVICE_ROLE_KEY"] ||
    "maluki-doc-link-fallback"
  );
}

function computeSig(docId: string, expBase36: string): string {
  return crypto
    .createHmac("sha256", getSigningSecret())
    .update(`${docId}:${expBase36}`)
    .digest("hex")
    .slice(0, 12);
}

/**
 * Gera um token curto (expBase36.hmac12) para links temporários de documentos no WhatsApp.
 */
export function signShortDocToken(docId: string, ttlSeconds = 48 * 3600, nowMs = Date.now()): string {
  const expSec = Math.floor(nowMs / 1000) + ttlSeconds;
  const expBase36 = expSec.toString(36);
  const sig = computeSig(docId, expBase36);
  return `${expBase36}.${sig}`;
}

/**
 * Valida o token curto e verifica se não expirou.
 */
export function verifyShortDocToken(docId: string, token: string, nowMs = Date.now()): boolean {
  const parts = token.trim().split(".");
  if (parts.length !== 2) return false;
  const [expBase36, sig] = parts;
  if (!expBase36 || !sig || sig.length !== 12) return false;

  const expSec = Number.parseInt(expBase36, 36);
  if (!Number.isFinite(expSec) || expSec < Math.floor(nowMs / 1000)) {
    return false;
  }

  const expected = computeSig(docId, expBase36);
  try {
    return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
  } catch {
    return false;
  }
}

/**
 * Monta a URL curta para abrir o documento pelo app (ex: http://viagens.gooses.cc/d/<id>?k=...).
 */
export function buildShortDocUrl(baseUrl: string, docId: string, ttlSeconds = 48 * 3600): string {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const token = signShortDocToken(docId, ttlSeconds);
  return `${cleanBase}/d/${docId}?k=${token}`;
}

/**
 * Gera token assinado para download público temporário do PDF do roteiro da viagem.
 */
export function signShortTripPdfToken(tripId: string, ttlSeconds = 72 * 3600, nowMs = Date.now()): string {
  return signShortDocToken(`pdf:${tripId}`, ttlSeconds, nowMs);
}

/**
 * Valida o token assinado para download do PDF do roteiro da viagem.
 */
export function verifyShortTripPdfToken(tripId: string, token: string, nowMs = Date.now()): boolean {
  return verifyShortDocToken(`pdf:${tripId}`, token, nowMs);
}

/**
 * Monta a URL curta para download do PDF do roteiro (ex: https://viagens.gooses.cc/r/<tripId>?k=...).
 */
export function buildShortTripPdfUrl(baseUrl: string, tripId: string, ttlSeconds = 72 * 3600): string {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const token = signShortTripPdfToken(tripId, ttlSeconds);
  return `${cleanBase}/r/${tripId}?k=${token}`;
}

const SHORT_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";

export interface ShortDocLinkEntry {
  code: string;
  docId: string;
  exp: number; // unix seconds
}

/**
 * Gera código curto de 7 caracteres legíveis para URLs `/s/<codigo>`.
 */
export function generateShortCode(length = 7): string {
  const bytes = crypto.randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += SHORT_ALPHABET[bytes[i]! % SHORT_ALPHABET.length];
  }
  return out;
}

/**
 * Normaliza e remove links curtos expirados de `notification_settings.shortLinks`.
 */
export function pruneShortDocLinks(raw: unknown, nowSec = Math.floor(Date.now() / 1000)): ShortDocLinkEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is ShortDocLinkEntry =>
      Boolean(item) &&
      typeof item === "object" &&
      typeof (item as ShortDocLinkEntry).code === "string" &&
      typeof (item as ShortDocLinkEntry).docId === "string" &&
      typeof (item as ShortDocLinkEntry).exp === "number" &&
      (item as ShortDocLinkEntry).exp > nowSec,
  );
}

/**
 * Reaproveita um código ainda válido (com pelo menos 12h restantes) ou cria um novo código de 7 caracteres.
 */
export function ensureShortDocLinks(
  existingRaw: unknown,
  docIds: string[],
  ttlSeconds = 7 * 24 * 3600,
  nowSec = Math.floor(Date.now() / 1000),
): { entries: ShortDocLinkEntry[]; codeByDocId: Map<string, string>; changed: boolean } {
  const valid = pruneShortDocLinks(existingRaw, nowSec);
  const usedCodes = new Set(valid.map((v) => v.code));
  const codeByDocId = new Map<string, string>();
  const nextEntries = [...valid];
  let changed = valid.length !== (Array.isArray(existingRaw) ? existingRaw.length : 0);

  for (const docId of docIds) {
    const reusable = valid.find((v) => v.docId === docId && v.exp - nowSec >= 12 * 3600);
    if (reusable) {
      codeByDocId.set(docId, reusable.code);
      continue;
    }

    let code = generateShortCode(7);
    while (usedCodes.has(code)) {
      code = generateShortCode(7);
    }
    usedCodes.add(code);
    nextEntries.push({ code, docId, exp: nowSec + ttlSeconds });
    codeByDocId.set(docId, code);
    changed = true;
  }

  return { entries: nextEntries, codeByDocId, changed };
}
