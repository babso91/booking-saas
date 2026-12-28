import { z } from "zod";

import { gildable, loyaltyCardFields } from "@/features/loyalty/card/schemas";

// The look of her emails (docs/EMAIL_LOOK_CONTRACT.md). The closed lists
// live here; the database checks the size, the logo and the images again.

// Mail apps turn "exemple.fr" into a link: anything shaped like an address
// is refused, these emails leave from Higani's own.
const ADDRESS = /:\/\/|www\.|[\p{L}\p{N}-]\.\p{L}{2,}/iu;
const CONTROL = /[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u;

const line = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `${max} caractères au plus.`)
    .refine((value) => !CONTROL.test(value), "Une seule ligne de texte.")
    .refine(
      (value) => !ADDRESS.test(value),
      "Pas d’adresse web ici, et une espace après chaque point.",
    )
    .transform((value) => value || null)
    .nullable();

const phrase = line(200);
const image = z.uuid().toLowerCase().nullable();

export const emailLookSchema = z.strictObject({
  v: z.literal(1),
  card: z
    .strictObject({
      ...loyaltyCardFields,
      name: line(28),
      layout: z.enum([
        "titre",
        "centre",
        "affiche",
        "embleme",
        "partout",
        "geante",
      ]),
    })
    .refine(gildable, { path: ["gild"] }),
  /** The colour behind the card. */
  background: loyaltyCardFields.base,
  patternedBackground: z.boolean(),
  /** The small line under the name. */
  line: line(34),
  style: z.enum(["billet", "affiche", "lettre"]),
  showCard: z.boolean(),
  /** null: the business's name. */
  signature: line(24),
  /** null: the base sentence. */
  phrases: z.strictObject({
    confirmation: phrase,
    reminder: phrase,
    changed: phrase,
    cancelled: phrase,
    slotFreed: phrase,
    refunded: phrase,
  }),
  /** Ids given by POST /api/email-look/images/:kind. */
  images: z.strictObject({
    cardGif: image,
    cardWebp: image,
    still: image,
    frieze: image,
    motif: image,
    background: image,
  }),
});

export const setEmailLookSchema = z.object({
  /** null: back to the default model. */
  look: emailLookSchema.nullable(),
  /** 0 before the first save. */
  expectedVersion: z.number().int().min(0),
});

export type EmailLook = z.output<typeof emailLookSchema>;
export type SetEmailLookInput = z.output<typeof setEmailLookSchema>;
export type EmailImageKind = keyof EmailLook["images"];

const KB = 1024;

/** What each image may be. Width in pixels. */
export const EMAIL_IMAGES: Record<
  EmailImageKind,
  { formats: string[]; maxBytes: number; maxWidth: number }
> = {
  cardGif: { formats: ["gif"], maxBytes: 1024 * KB, maxWidth: 600 },
  cardWebp: { formats: ["webp"], maxBytes: 900 * KB, maxWidth: 1200 },
  still: { formats: ["png", "jpeg"], maxBytes: 300 * KB, maxWidth: 1200 },
  frieze: { formats: ["png", "jpeg"], maxBytes: 200 * KB, maxWidth: 1200 },
  motif: { formats: ["png"], maxBytes: 100 * KB, maxWidth: 600 },
  background: { formats: ["png"], maxBytes: 100 * KB, maxWidth: 600 },
};

export const emailImageKindSchema = z.enum(
  Object.keys(EMAIL_IMAGES) as [EmailImageKind, ...EmailImageKind[]],
);
