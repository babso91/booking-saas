import type { Look, SiteConfig } from "../engine/config";
import { canonical } from "./canonical";

// Higani point 121: changing universe changes how her page looks, never
// what it says. Every key of a site is classified here, so a new one
// cannot be added without saying whether it is hers (kept) or the
// universe's (taken from the new one, or as she had left it there):
// TypeScript refuses an unclassified key. Her services, hours and reviews are not in the site at all.

const KIND: { [Key in keyof SiteConfig]-?: "hers" | "universe" } = {
  universe: "universe",
  tokens: "universe",
  sections: "universe",
  booking: "universe",
  quickBook: "universe",
  living: "universe",
  looks: "universe",
  brand: "hers",
  content: "hers",
  presentation: "hers",
  hidden: "hers",
  bookingFormat: "hers",
  practical: "hers",
  links: "hers",
  contact: "hers",
  infoSections: "hers",
  unlisted: "hers",
  foldCategories: "hers",
  foldTexts: "hers",
  foldReviews: "hers",
  foldQuestions: "hers",
};

/** Her keys (what she wrote and chose), as listed above. */
export const herKeys = (Object.keys(KIND) as (keyof SiteConfig)[]).filter(
  (key) => KIND[key] === "hers",
);

const lookOf = ({
  tokens,
  sections,
  booking,
  quickBook,
}: SiteConfig): Look => ({
  tokens,
  sections,
  booking,
  quickBook,
});

/**
 * Her site in another universe: its design, all of her content. What she
 * had changed in the universe she leaves is kept aside, and given back the
 * day she returns to it. `left`: that universe as it comes.
 */
export function inUniverse(
  draft: SiteConfig,
  universe: SiteConfig,
  left: SiteConfig,
): SiteConfig {
  const { [universe.universe]: back, ...looks } = draft.looks ?? {};
  if (canonical(lookOf(draft)) !== canonical(lookOf(left)))
    looks[draft.universe] = lookOf(draft);
  const next: Record<string, unknown> = { ...universe, ...back };
  for (const key of herKeys) {
    if (draft[key] !== undefined) next[key] = draft[key];
  }
  if (Object.keys(looks).length) next.looks = looks;
  return next as SiteConfig;
}
