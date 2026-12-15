import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

import type { GroupQuoteDraft } from "./model";

export type SignedQuotePayload = {
  v: 1;
  businessName: string;
  businessSlug: string;
  issuedAt: string;
  expiresAt: string;
  draft: GroupQuoteDraft;
};

const lineSchema = z.object({
  id: z.string().min(1).max(32),
  label: z.string().trim().min(1).max(160),
  quantity: z.number().int().min(1).max(50),
  unitPriceCents: z.number().int().min(0).max(5_000_000),
  unitDurationMinutes: z.number().int().min(0).max(1_440),
  note: z.string().max(240).optional(),
});

export const groupQuoteDraftSchema = z.object({
  title: z.string().trim().min(2).max(160),
  clientName: z.string().trim().max(120),
  eventDate: z.string().trim().max(32),
  locationNote: z.string().trim().max(200),
  lines: z.array(lineSchema).min(1).max(20),
  discountPercent: z.number().min(0).max(90),
  depositMode: z.enum(["none", "deposit", "arrhes"]),
  depositPercent: z.number().int().min(0).max(100),
  validDays: z.number().int().min(1).max(90),
  currency: z.string().regex(/^[A-Z]{3}$/),
  notes: z.string().trim().max(600),
});

const payloadSchema = z.object({
  v: z.literal(1),
  businessName: z.string().min(1).max(160),
  businessSlug: z.string().min(1).max(120),
  issuedAt: z.string().min(10).max(40),
  expiresAt: z.string().min(10).max(40),
  draft: groupQuoteDraftSchema,
});

function signingSecret(): string {
  const envSecret =
    process.env.GROUP_QUOTE_SIGNING_SECRET?.trim() ||
    process.env.CLIENT_HUB_SESSION_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (envSecret && envSecret.length >= 16) return envSecret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("Missing GROUP_QUOTE_SIGNING_SECRET in production");
  }
  return "higani-local-dev-group-quote-signing-secret";
}

function signEncoded(encoded: string): string {
  return createHmac("sha256", signingSecret())
    .update(encoded, "utf8")
    .digest("base64url");
}

export function encodeSignedQuoteToken(payload: SignedQuotePayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url",
  );
  const sig = signEncoded(encoded);
  return `${encoded}.${sig}`;
}

export type VerifiedQuoteResult =
  | { ok: true; payload: SignedQuotePayload; expired: boolean }
  | { ok: false; reason: "invalid_token" };

export function verifySignedQuoteToken(
  token: string,
  nowMs = Date.now(),
): VerifiedQuoteResult {
  const trimmed = token.trim();
  const dot = trimmed.indexOf(".");
  if (dot <= 0 || dot !== trimmed.lastIndexOf(".")) {
    return { ok: false, reason: "invalid_token" };
  }
  const encoded = trimmed.slice(0, dot);
  const providedSig = trimmed.slice(dot + 1);
  if (!encoded || !providedSig || encoded.length > 8192) {
    return { ok: false, reason: "invalid_token" };
  }

  const expectedSig = signEncoded(encoded);
  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, reason: "invalid_token" };
  }

  try {
    const raw = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    const parsed = payloadSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, reason: "invalid_token" };
    const expiresMs = Date.parse(parsed.data.expiresAt);
    const expired = Number.isFinite(expiresMs) && nowMs > expiresMs;
    return { ok: true, payload: parsed.data, expired };
  } catch {
    return { ok: false, reason: "invalid_token" };
  }
}
