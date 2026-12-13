/**
 * Zero-cost 1-tap messaging & GPS helpers for field & studio professionals.
 * Opens the professional's native WhatsApp / SMS / Maps app pre-filled —
 * zero SMS gateway spend for Higani.
 */

/**
 * Normalizes a phone number into E.164 digits suitable for `sms:+...`.
 * Handles French local numbers (`06 12 34 56 78` -> `+33612345678`),
 * `0033...` and already-international `+...` numbers.
 */
export function normalizePhoneE164(
  raw: string | null | undefined,
): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const hasPlus = trimmed.startsWith("+");
  const digits = trimmed.replace(/\D+/g, "");
  if (digits.length < 8 || digits.length > 15) return null;

  if (hasPlus) {
    return `+${digits}`;
  }
  if (digits.startsWith("00") && digits.length >= 10) {
    return `+${digits.slice(2)}`;
  }
  if (digits.startsWith("0") && digits.length === 10) {
    return `+33${digits.slice(1)}`;
  }
  if (digits.startsWith("33") && digits.length === 11) {
    return `+${digits}`;
  }
  return `+${digits}`;
}

/** WhatsApp `wa.me` expects digits only, without leading `+`. */
export function normalizePhoneForWhatsApp(
  raw: string | null | undefined,
): string | null {
  const e164 = normalizePhoneE164(raw);
  return e164 ? e164.slice(1) : null;
}

export type QuickContactContext = {
  clientFirstName: string;
  businessName: string;
  serviceName: string;
  /** Wall-clock date label (e.g. "mardi 15 décembre") */
  dateLabel?: string;
  /** Wall-clock start time (e.g. "14h00" or "14h00 – 14h30") */
  timeLabel?: string;
  etaMinutes?: number;
};

export function buildEnRouteMessage(ctx: QuickContactContext): string {
  const eta = Math.max(5, Math.min(90, Math.trunc(ctx.etaMinutes ?? 15)));
  const firstName = ctx.clientFirstName.trim();
  const greeting = firstName ? `Bonjour ${firstName},` : "Bonjour,";
  return `${greeting} c’est ${ctx.businessName.trim()}. Je suis en route pour votre rendez-vous (${ctx.serviceName.trim()}), j’arrive dans environ ${eta} min.`;
}

export function buildReminderMessage(ctx: QuickContactContext): string {
  const firstName = ctx.clientFirstName.trim();
  const greeting = firstName ? `Bonjour ${firstName},` : "Bonjour,";
  const when = [ctx.dateLabel, ctx.timeLabel ? `à ${ctx.timeLabel}` : ""]
    .filter(Boolean)
    .join(" ");
  const schedulePart = when ? ` prévu ${when}` : "";
  return `${greeting} petit rappel de votre rendez-vous avec ${ctx.businessName.trim()} (${ctx.serviceName.trim()})${schedulePart}. À très vite !`;
}

export function buildWhatsAppUrl(
  phone: string | null | undefined,
  message: string,
): string | null {
  const digits = normalizePhoneForWhatsApp(phone);
  if (!digits) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export function buildSmsUri(
  phone: string | null | undefined,
  message: string,
): string | null {
  const e164 = normalizePhoneE164(phone);
  if (!e164) return null;
  return `sms:${e164}?body=${encodeURIComponent(message)}`;
}

/** Universal Google Maps directions URL (works on iOS, Android & Desktop). */
export function buildMapsDirectionsUrl(
  address: string | null | undefined,
): string | null {
  const clean = address?.trim();
  if (!clean) return null;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(clean)}`;
}
