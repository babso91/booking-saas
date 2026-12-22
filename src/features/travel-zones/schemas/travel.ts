import { z } from "zod";

export const ARRIVAL_WINDOW_OPTIONS = [0, 15, 30, 45, 60] as const;
export type ArrivalWindowMinutes = (typeof ARRIVAL_WINDOW_OPTIONS)[number];

export const WEEKDAY_LABELS_FR: Record<number, string> = {
  1: "Lundi",
  2: "Mardi",
  3: "Mercredi",
  4: "Jeudi",
  5: "Vendredi",
  6: "Samedi",
  0: "Dimanche",
};

/** French postal code pattern: 2-digit department prefix up to full 5-digit code. */
export const postalCodePatternSchema = z
  .string()
  .trim()
  .regex(
    /^[0-9]{2,5}$/,
    "Indiquez un code postal (5 chiffres) ou un préfixe département/secteur (2 à 4 chiffres).",
  );

export const fullPostalCodeSchema = z
  .string()
  .trim()
  .regex(/^[0-9]{5}$/, "Code postal invalide (5 chiffres attendus).");

export const travelZoneInputSchema = z.object({
  id: z.uuid().optional(),
  /** 0 = Sunday … 6 = Saturday, aligned with public.business_hours. */
  weekday: z.number().int().min(0).max(6),
  label: z
    .string()
    .trim()
    .min(1, "Le nom du secteur est obligatoire.")
    .max(80, "80 caractères maximum."),
  postalCodes: z
    .array(postalCodePatternSchema)
    .min(1, "Ajoutez au moins un code postal ou préfixe.")
    .max(50, "50 codes postaux maximum par secteur.")
    .transform((codes) => [...new Set(codes)]),
});

export type TravelZoneDto = {
  id: string;
  weekday: number;
  label: string;
  postalCodes: string[];
};

export const replaceTravelSettingsSchema = z
  .object({
    enabled: z.boolean(),
    travelBufferMinutes: z.number().int().min(0).max(180),
    arrivalWindowMinutes: z.union([
      z.literal(0),
      z.literal(15),
      z.literal(30),
      z.literal(45),
      z.literal(60),
    ]),
    travelFeeCents: z.number().int().min(0).max(100_000),
    requireAccessNotes: z.boolean(),
    enRouteEtaMinutes: z.number().int().min(5).max(90),
    zones: z.array(travelZoneInputSchema).max(35),
  })
  .superRefine((value, ctx) => {
    const seen = new Set<string>();
    value.zones.forEach((zone, index) => {
      const key = `${zone.weekday}:${zone.label.toLowerCase()}`;
      if (seen.has(key)) {
        ctx.addIssue({
          code: "custom",
          path: ["zones", index, "label"],
          message: "Un secteur porte déjà ce nom sur ce jour.",
        });
      }
      seen.add(key);
    });
  });

export type ReplaceTravelSettingsInput = z.output<
  typeof replaceTravelSettingsSchema
>;

export type BusinessTravelSettingsDto = {
  enabled: boolean;
  travelBufferMinutes: number;
  arrivalWindowMinutes: ArrivalWindowMinutes;
  travelFeeCents: number;
  requireAccessNotes: boolean;
  enRouteEtaMinutes: number;
  zones: TravelZoneDto[];
};

export type PublicTravelConfigDto = Omit<
  BusinessTravelSettingsDto,
  "enRouteEtaMinutes"
> & {
  /**
   * UUIDs of online-bookable services marked `is_mobile = true` (empty when
   * travel mode is disabled). Populated by `get_public_travel_config` (#219).
   */
  mobileServiceIds?: string[];
};

export const serviceAddressInputSchema = z.object({
  address: z
    .string()
    .trim()
    .min(4, "L’adresse d’intervention est obligatoire.")
    .max(300, "300 caractères maximum."),
  postalCode: fullPostalCodeSchema,
  city: z.string().trim().min(1, "La ville est obligatoire.").max(120),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  accessNotes: z
    .preprocess(
      (value) =>
        typeof value === "string" && value.trim() === "" ? undefined : value,
      z.string().trim().max(500, "500 caractères maximum.").optional(),
    )
    .optional(),
});

export type ServiceAddressInput = z.output<typeof serviceAddressInputSchema>;

export const addressSearchQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .min(3, "Saisissez au moins 3 caractères.")
    .max(200, "Requête trop longue."),
  postcode: z
    .preprocess(
      (value) =>
        typeof value === "string" && value.trim() === "" ? undefined : value,
      fullPostalCodeSchema.optional(),
    )
    .optional(),
  limit: z.coerce.number().int().min(1).max(8).default(5),
});

export const markEnRouteSchema = z.object({
  appointmentId: z.uuid(),
});
