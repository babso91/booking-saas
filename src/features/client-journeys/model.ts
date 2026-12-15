export type PublicPaymentMode = "none" | "card_hold" | "deposit" | "arrhes";

export type PublicPaymentPolicy = {
  mode: PublicPaymentMode;
  amountCents: number | null;
  percent: number | null;
  cancelNoticeHours: number;
  currency: string;
};

export type PublicTravelZone = {
  id: string;
  weekday: number;
  label: string;
  postalCodes: string[];
};

export type PublicAddressSuggestion = {
  label: string;
  postalCode: string;
  city: string;
  lat: number | null;
  lng: number | null;
};

export type ClientPackageItem = {
  id: string;
  title: string;
  serviceName: string;
  totalSessions: number;
  remainingSessions: number;
  expiresAt: string | null;
};

export type ClientReceiptItem = {
  id: string;
  number: string;
  kind: "invoice" | "deposit_receipt" | "attestation";
  issuedAt: string;
  amountCents: number;
  currency: string;
  serviceName: string;
  downloadPath: string;
};

export const ALLOWED_CLIENT_PHOTO_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export const MAX_CLIENT_PHOTO_COUNT = 4;
export const MAX_CLIENT_PHOTO_BYTES = 2 * 1024 * 1024; // 2 Mo

/** Formats a cent amount cleanly in French locale. */
export function formatEuroCents(cents: number, currency = "EUR"): string {
  const amount = Math.max(0, cents) / 100;
  try {
    return new Intl.NumberFormat("fr-FR", {
      style: "currency",
      currency,
      minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${amount.toFixed(2).replace(".", ",")} €`;
  }
}

/** Computes the amount due today vs remaining on site from Codex #196 policy. */
export function computeClientPaymentBreakdown(
  servicePriceCents: number,
  policy: PublicPaymentPolicy,
): {
  dueNowCents: number;
  remainingOnSiteCents: number;
  isCardHoldOnly: boolean;
} {
  const safeTotal = Math.max(0, Math.round(servicePriceCents));
  if (policy.mode === "none") {
    return {
      dueNowCents: 0,
      remainingOnSiteCents: safeTotal,
      isCardHoldOnly: false,
    };
  }
  if (policy.mode === "card_hold") {
    return {
      dueNowCents: 0,
      remainingOnSiteCents: safeTotal,
      isCardHoldOnly: true,
    };
  }
  let due = 0;
  if (policy.amountCents !== null && policy.amountCents > 0) {
    due = Math.min(safeTotal, Math.round(policy.amountCents));
  } else if (policy.percent !== null && policy.percent > 0) {
    due = Math.min(
      safeTotal,
      Math.round((safeTotal * Math.min(100, policy.percent)) / 100),
    );
  }
  return {
    dueNowCents: due,
    remainingOnSiteCents: Math.max(0, safeTotal - due),
    isCardHoldOnly: false,
  };
}

/** Matches a postal code against weekday tour zones (Gemini #186). */
export function checkPostalCodeForWeekday(
  postalCode: string,
  weekday: number,
  zones: PublicTravelZone[],
): {
  covered: boolean;
  matchedLabel: string | null;
  suggestedWeekdays: number[];
} {
  const clean = postalCode.trim();
  if (!/^\d{5}$/.test(clean) || zones.length === 0) {
    return {
      covered: zones.length === 0,
      matchedLabel: null,
      suggestedWeekdays: [],
    };
  }

  const matchesZone = (z: PublicTravelZone) =>
    z.postalCodes.some((prefix) => clean.startsWith(prefix.trim()));

  const todayZones = zones.filter((z) => z.weekday === weekday);
  const direct = todayZones.find(matchesZone);
  if (direct) {
    return {
      covered: true,
      matchedLabel: direct.label,
      suggestedWeekdays: [],
    };
  }

  // If the weekday has no configured restriction, allow unless other days claim this postal code.
  const otherDays = Array.from(
    new Set(
      zones
        .filter((z) => z.weekday !== weekday && matchesZone(z))
        .map((z) => z.weekday),
    ),
  ).sort((a, b) => a - b);

  if (todayZones.length === 0 && otherDays.length === 0) {
    return { covered: true, matchedLabel: null, suggestedWeekdays: [] };
  }

  return {
    covered: false,
    matchedLabel: null,
    suggestedWeekdays: otherDays,
  };
}

/** Formats an arrival window like "14 h 00 – 14 h 30". */
export function formatClientArrivalWindow(
  startTimeHHMM: string,
  windowMinutes: number,
): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(startTimeHHMM.trim());
  if (!match || windowMinutes <= 0) return startTimeHHMM;
  const startTotal = Number(match[1]) * 60 + Number(match[2]);
  const endTotal = (startTotal + windowMinutes) % (24 * 60);
  const fmt = (mins: number) => {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${String(h).padStart(2, "0")} h ${String(m).padStart(2, "0")}`;
  };
  return `${fmt(startTotal)} – ${fmt(endTotal)}`;
}

/** Validates a photo file before sending to POST /api/public/booking-requests (#187). */
export function validateClientPhotoFile(file: {
  type: string;
  size: number;
  name?: string;
}): string | null {
  if (!ALLOWED_CLIENT_PHOTO_MIME.has(file.type)) {
    return "Format accepté : JPEG, PNG ou WebP uniquement.";
  }
  if (file.size <= 0) {
    return "Le fichier est vide.";
  }
  if (file.size > MAX_CLIENT_PHOTO_BYTES) {
    return "Chaque photo doit faire moins de 2 Mo.";
  }
  return null;
}

/** Normalizes and validates a Higani gift card code (Gemini #192). */
export function normalizeGiftCardCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, "");
}

export function isValidGiftCardCode(raw: string): boolean {
  return /^HIG-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(normalizeGiftCardCode(raw));
}

export function computeGiftCardNetDue(
  dueCents: number,
  giftCardBalanceCents: number,
): { appliedCents: number; netDueCents: number } {
  const safeDue = Math.max(0, Math.round(dueCents));
  const safeBalance = Math.max(0, Math.round(giftCardBalanceCents));
  const applied = Math.min(safeDue, safeBalance);
  return {
    appliedCents: applied,
    netDueCents: safeDue - applied,
  };
}

/** Computes status and progress percentage for a client session package (#197). */
export function packageProgress(
  pkg: ClientPackageItem,
  now = new Date(),
): {
  usedSessions: number;
  percentRemaining: number;
  status: "active" | "exhausted" | "expired";
} {
  const total = Math.max(1, pkg.totalSessions);
  const remaining = Math.max(0, Math.min(total, pkg.remainingSessions));
  const expired =
    pkg.expiresAt !== null && new Date(pkg.expiresAt).getTime() < now.getTime();
  const status = expired ? "expired" : remaining === 0 ? "exhausted" : "active";
  return {
    usedSessions: total - remaining,
    percentRemaining: Math.round((remaining / total) * 100),
    status,
  };
}

/** Ensures a receipt download link is a safe relative Hub path (never an external URL). */
export function isSafeHubReceiptPath(path: string): boolean {
  return (
    path.startsWith("/api/client-hub/receipts") &&
    !path.includes("://") &&
    !path.includes("..")
  );
}
