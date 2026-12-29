import { z } from "zod";

export const tabNames = {
  original: "De l’univers",
  wave: "Vague",
  beam: "Faisceau",
  orbit: "Orbite",
  rise: "Relief",
} as const;

/** How her day opens in the Studio style: a poster, or her hours in living grains. */
export const openingNames = {
  affiche: "Affiche",
  nuit: "Vivante, de nuit",
  jour: "Vivante, de jour",
  couleur: "Vivante, en couleur",
} as const;

/** "" leaves it to her universe. */
const ownColor = z.union([z.literal(""), z.string().regex(/^#[0-9a-f]{6}$/i)]);

export const finishOptions = z.object({
  opening: z.enum(["affiche", "nuit", "jour", "couleur"]),
  material: z.enum(["clear", "frost", "tinted"]).optional(),
  transparency: z.number().int().min(20).max(95).optional(),
  bend: z.number().min(0.4).max(2).optional(),
  reflections: z.number().min(0.4).max(1.6).optional(),
  quality: z.enum(["auto", "eco", "high"]).optional(),
  glassColor: ownColor.optional(),
  iconColor: ownColor,
  barColor: ownColor,
  tabColor: ownColor,
  dateNavigation: z.enum(["strip", "reel"]).optional(),
  tabs: z.enum(["original", "wave", "beam", "orbit", "rise"]),
  lighting: z.enum(["light", "dark", "system"]),
  backdrop: z.enum(["plain", "universe", "photo"]),
  notificationBadge: z.enum(["dot", "count"]),
  notificationColor: z.string().regex(/^#[0-9a-f]{6}$/i),
});
export type Finish = z.infer<typeof finishOptions>;
export const defaultFinish: Finish = {
  opening: "affiche",
  iconColor: "",
  barColor: "",
  tabColor: "",
  tabs: "original",
  lighting: "light",
  backdrop: "plain",
  notificationBadge: "dot",
  notificationColor: "#d9367f",
};
export type FinishPatch = Partial<Finish>;

// Individual metadata keys let concurrent changes to colour, tabs and other
// memberships coexist. These values are presentation only, never permissions.
export const finishKey = (membership: string, field: keyof Finish) =>
  `higani_finish_${membership}_${field}`;

export function readFinish(
  metadata: Record<string, unknown> | undefined,
  membership: string,
): Finish {
  function option<K extends keyof Finish>(key: K): Finish[K] {
    const parsed = finishOptions.shape[key].safeParse(
      metadata?.[finishKey(membership, key)],
    );
    return parsed.success ? (parsed.data as Finish[K]) : defaultFinish[key];
  }
  return {
    opening: option("opening"),
    material: option("material"),
    transparency: option("transparency"),
    bend: option("bend"),
    reflections: option("reflections"),
    quality: option("quality"),
    glassColor: option("glassColor"),
    dateNavigation: option("dateNavigation"),
    iconColor: option("iconColor"),
    barColor: option("barColor"),
    tabColor: option("tabColor"),
    tabs: option("tabs"),
    lighting: option("lighting"),
    backdrop: option("backdrop"),
    notificationBadge: option("notificationBadge"),
    notificationColor: option("notificationColor"),
  };
}
