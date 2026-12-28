import { z } from "zod";

// The loyalty card's look (docs/LOYALTY_CARD_CONTRACT.md). The closed lists
// live here; the database checks the size and the logo again.

const color = z.string().regex(/^#[0-9a-f]{6}$/);
const graphemes = new Intl.Segmenter("fr", { granularity: "grapheme" });

/** Shared with the emails' look, which has its own layouts. */
export const loyaltyCardFields = {
  v: z.literal(1),
  /** null: the business's name. */
  name: z.string().trim().min(1).max(28).nullable(),
  /** null: the name's first letter. */
  letter: z
    .string()
    .trim()
    .min(1)
    .max(32)
    .refine((value) => [...graphemes.segment(value)].length <= 3)
    .nullable(),
  matter: z.enum([
    "papier",
    "laque",
    "resine",
    "nacre",
    "holo",
    "paillettes",
    "metal",
    "velours",
  ]),
  layout: z.enum(["titre", "centre", "affiche", "embleme", "discret"]),
  font: z.enum([
    "bodoni",
    "news",
    "italique",
    "shoulders",
    "marcellus",
    "jost",
    "mono",
  ]),
  base: color,
  one: color,
  two: color,
  edge: color,
  metal: z.enum(["or", "argent", "cuivre", "rose"]).nullable(),
  gild: z.boolean(),
  motif: z.enum([
    "aucun",
    "lettre",
    "logo",
    "fleur",
    "marguerite",
    "feuille",
    "papillon",
    "coeur",
    "etoile",
    "eclat",
    "lune",
    "goutte",
    "eclair",
    "vague",
    "perle",
  ]),
  pattern: z.enum(["aucun", "seme", "toile", "geant", "pluie", "couronne"]),
  size: z.union([z.literal(0), z.literal(1), z.literal(2)]),
  /** One of her ready photos; null: no logo. */
  logo: z.uuid().toLowerCase().nullable(),
};

/** Gilding needs a metal. */
export const gildable = (look: { gild: boolean; metal: string | null }) =>
  !look.gild || look.metal !== null;

export const loyaltyCardLookSchema = z
  .strictObject(loyaltyCardFields)
  .refine(gildable, { path: ["gild"] });

export const setLoyaltyCardLookSchema = z.object({
  /** null: back to the standard card. */
  look: loyaltyCardLookSchema.nullable(),
  /** 0 before the first save. */
  expectedVersion: z.number().int().min(0),
});

export type LoyaltyCardLook = z.output<typeof loyaltyCardLookSchema>;
export type SetLoyaltyCardLookInput = z.output<typeof setLoyaltyCardLookSchema>;
