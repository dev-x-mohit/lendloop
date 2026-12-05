/**
 * Web Crypto HMAC-SHA256 signing and constant-time verification
 * for bidirectional Convex <-> n8n webhook security.
 */

const SIGNATURE_MAX_AGE_MS = 5 * 60 * 1000; // 5 minutes replay protection

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

export async function signHmacPayload(
  secret: string,
  timestamp: string,
  body: string
): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const data = encoder.encode(`${timestamp}.${body}`);
  const signature = await crypto.subtle.sign("HMAC", key, data);
  return `sha256=${toHex(signature)}`;
}

export async function verifyHmacRequest(params: {
  secret: string;
  timestampHeader: string | null;
  signatureHeader: string | null;
  rawBody: string;
}): Promise<{ valid: boolean; reason?: string }> {
  const { secret, timestampHeader, signatureHeader, rawBody } = params;

  if (!timestampHeader || !signatureHeader) {
    return { valid: false, reason: "Missing signature or timestamp header." };
  }

  const timestampMs = Number(timestampHeader);
  if (!Number.isFinite(timestampMs)) {
    return { valid: false, reason: "Invalid timestamp header." };
  }

  if (Math.abs(Date.now() - timestampMs) > SIGNATURE_MAX_AGE_MS) {
    return { valid: false, reason: "Signature timestamp expired." };
  }

  const expected = await signHmacPayload(secret, timestampHeader, rawBody);
  if (!timingSafeEqual(expected, signatureHeader)) {
    return { valid: false, reason: "Invalid HMAC signature." };
  }

  return { valid: true };
}
