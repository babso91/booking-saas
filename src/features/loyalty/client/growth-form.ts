import type { GrowthRulesDto } from "../growth/data";
import type { GrowthRulesInput } from "../growth/schemas";

// Levels and referral as the professional types them, and the command sent to
// setLoyaltyGrowthRulesAction. PostgreSQL checks everything again
// (docs/LOYALTY_TIERS_CONTRACT.md).

export const MOST_TIERS = 5;

export type TierDraft = {
  /** This row on the screen; the server names a level after its threshold. */
  key: string;
  name: string;
  threshold: string;
  perk: string;
};
export type GrowthDraft = {
  tiers: TierDraft[];
  windowDays: number;
  referral: boolean;
  points: string;
};

export function growthDraft(rules: GrowthRulesDto): GrowthDraft {
  return {
    tiers: rules.tiers.map((tier) => ({
      key: tier.id,
      name: tier.name,
      threshold: String(tier.threshold),
      perk: tier.perk ?? "",
    })),
    windowDays: rules.windowDays,
    referral: rules.referralPoints !== null,
    points: String(rules.referralPoints ?? 50),
  };
}

/** A first ladder, in words that suit anyone and any trade. */
export const firstTiers = (): TierDraft[] => [
  { key: "a", name: "Fidèle", threshold: "3", perk: "" },
  { key: "b", name: "Complice", threshold: "8", perk: "" },
  { key: "c", name: "Privilège", threshold: "15", perk: "" },
];

const whole = (text: string) =>
  /^\d{1,5}$/.test(text.trim()) ? Number(text) : null;

/** By threshold; one still being typed keeps its place at the end. */
export const inOrder = (tiers: TierDraft[]) =>
  tiers.toSorted(
    (a, b) =>
      (whole(a.threshold) ?? Infinity) - (whole(b.threshold) ?? Infinity) || 0,
  );

export type GrowthErrors = {
  /** By row: what is wrong with its name or its number of visits. */
  tiers: Record<string, { name?: string; threshold?: string }>;
  points?: string;
};

export function checkGrowth(
  draft: GrowthDraft,
  version: number,
): { command: GrowthRulesInput } | { errors: GrowthErrors } {
  const tiers = inOrder(draft.tiers);
  const errors: GrowthErrors = { tiers: {} };
  const seen = new Set<number>();
  for (const { key, name, threshold } of tiers) {
    const visits = whole(threshold);
    const wrong = {
      ...(name.trim() ? {} : { name: "Donne-lui un nom." }),
      ...(visits === null || visits < 1 || visits > 500
        ? { threshold: "De 1 à 500." }
        : seen.has(visits)
          ? { threshold: "Déjà pris." }
          : {}),
    };
    if (visits !== null) seen.add(visits);
    if (Object.keys(wrong).length) errors.tiers[key] = wrong;
  }
  const points = whole(draft.points);
  if (draft.referral && (points === null || points < 1 || points > 10_000))
    errors.points = "Un nombre entier, de 1 à 10 000.";
  if (Object.keys(errors.tiers).length || errors.points) return { errors };
  return {
    command: {
      tiers: tiers.map((tier) => ({
        name: tier.name.trim(),
        threshold: whole(tier.threshold)!,
        perk: tier.perk.trim() || null,
      })),
      windowDays: draft.windowDays,
      referralPoints: draft.referral ? points : null,
      expectedVersion: version,
    },
  };
}

/** What would be saved, compared to what is. */
export function growthDirty(draft: GrowthDraft, rules: GrowthRulesDto) {
  const saved = growthDraft(rules);
  const said = (value: GrowthDraft) =>
    JSON.stringify([
      value.tiers.map(({ name, threshold, perk }) => [
        name.trim(),
        threshold.trim(),
        perk.trim(),
      ]),
      value.windowDays,
      value.referral && value.points.trim(),
    ]);
  return said(draft) !== said(saved);
}

const windows: Record<number, string> = {
  90: "3 derniers mois",
  180: "6 derniers mois",
  365: "12 derniers mois",
  730: "24 derniers mois",
};
export const windowLabel = (days: number) =>
  windows[days] ?? `${days} derniers jours`;
export const windowChoices = (current: number) =>
  [...new Set([...Object.keys(windows).map(Number), current])].sort(
    (a, b) => a - b,
  );

export const visits = (count: number) =>
  `${count}\u00a0visite${count > 1 ? "s" : ""}`;
