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
