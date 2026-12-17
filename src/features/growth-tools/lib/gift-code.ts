// Unambiguous uppercase alphanumeric alphabet (no 0/O/1/I/L).
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function generateGiftCardCode(
  randomBytesImpl?: (size: number) => Uint8Array,
): string {
  const bytes = new Uint8Array(8);
  if (randomBytesImpl) {
    bytes.set(randomBytesImpl(8).slice(0, 8));
  } else if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 8; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }

  let raw = "";
  for (let i = 0; i < 8; i += 1) {
    raw += ALPHABET[bytes[i]! % ALPHABET.length];
  }
  return `HIG-${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
}

export function normalizeGiftCardCode(input: string): string {
  const cleaned = input.toUpperCase().replace(/[^A-Z0-9]+/g, "");
  if (cleaned.startsWith("HIG") && cleaned.length === 11) {
    return `HIG-${cleaned.slice(3, 7)}-${cleaned.slice(7, 11)}`;
  }
  return input.trim().toUpperCase();
}

export function isGiftCardExpired(
  expiresAtIso: string,
  nowMs = Date.now(),
): boolean {
  return Date.parse(expiresAtIso) < nowMs;
}

export function buildGoogleReviewMessage(params: {
  businessName: string;
  reviewUrl: string;
  clientFirstName?: string;
  customMessage?: string | null;
}): string {
  const first = params.clientFirstName?.trim();
  const greeting = first ? `Bonjour ${first},` : "Bonjour,";
  const body =
    params.customMessage?.trim() ||
    `merci pour votre visite chez ${params.businessName.trim()} ! Si vous avez apprécié le rendez-vous, un petit avis Google en 30 secondes m’aide énormément :`;
  return `${greeting} ${body} ${params.reviewUrl.trim()}`;
}
