import { z } from "zod";

import { optionChoiceIdsSchema } from "@/features/catalog/schemas";
import {
  localDateSchema,
  localDateTimeSchema,
} from "@/features/availability/schemas/availability";
import { clientContactFields } from "@/features/crm/schemas/contact";
import { daysBetweenLocalDates } from "@/lib/time/local-date";

// Inputs of the professional agenda. Dates and times are wall-clock values in
// the business time zone; PostgreSQL converts them (src/lib/time/business-time.ts).
// No business identifier is ever accepted: the tenant comes from the session.

/** Longest range one agenda read may cover (a 6-week month grid). */
export const MAX_AGENDA_RANGE_DAYS = 42;

/** Local wall-clock start time `HH:MM` (00:00–23:59). */
export const startTimeSchema = z
  .string()
  .regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, "Heure invalide (HH:MM).");

/**
 * Free text: Unicode NFC first (a precomposed "É" and "E" + combining acute
 * become the same string, as in the database), then trimmed.
 */
const nfcTrimmed = () =>
  z.string().transform((value) => value.normalize("NFC").trim());

const optionalText = (max: number) =>
  nfcTrimmed()
    .pipe(z.string().max(max))
    .nullish()
    .transform((value) => (value ? value : null));

const versionSchema = z.number().int().min(1);

const areLocalDates = (...values: string[]) =>
  values.every((value) => localDateSchema.safeParse(value).success);

export const agendaRangeSchema = z
  .object({
    /** First local day shown, inclusive. */
    startDate: localDateSchema,
    /** Last local day shown, inclusive. */
    endDate: localDateSchema,
    includeCancelled: z.boolean().default(false),
  })
  .superRefine((range, ctx) => {
    // Zod 4 still runs refinements after a format issue on a field.
    if (!areLocalDates(range.startDate, range.endDate)) return;

    const days = daysBetweenLocalDates(range.startDate, range.endDate) + 1;

    if (days < 1) {
      ctx.addIssue({
        code: "custom",
        message: "La fin doit être après le début.",
        path: ["endDate"],
      });
    } else if (days > MAX_AGENDA_RANGE_DAYS) {
      ctx.addIssue({
        code: "custom",
        message: `Période limitée à ${MAX_AGENDA_RANGE_DAYS} jours.`,
        path: ["endDate"],
      });
    }
  });

export const appointmentIdSchema = z.object({ appointmentId: z.uuid() });

// The customer contact rules shared with the CRM (one definition).
const newClientSchema = z.object({
  type: z.literal("new"),
  ...clientContactFields,
});

export const appointmentClientSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("existing"), clientId: z.uuid() }),
  newClientSchema,
]);

/**
 * Which instant is meant when `date` + `time` falls in the repeated autumn
 * hour (02:00–02:59 on the last Sunday of October in Paris): `first` =
 * before the clocks go back (summer offset), `second` = after. Required in
 * that hour only (`ambiguous_local_time` otherwise), ignored elsewhere.
 */
export const occurrenceSchema = z.enum(["first", "second"]);

/**
 * `occurrence` as sent by the UI. Single rule: send the `startOccurrence`
 * read from the agenda as is. `null` (the value outside the repeated hour)
 * and an absent field are the same thing: "no occurrence given".
 */
const occurrenceInputSchema = occurrenceSchema
  .nullish()
  .transform((value) => value ?? undefined);

export const createAppointmentSchema = z.object({
  date: localDateSchema,
  time: startTimeSchema,
  occurrence: occurrenceInputSchema,
  serviceId: z.uuid(),
  /** The answers chosen for the service's options; absent: none. */
  optionChoiceIds: optionChoiceIdsSchema.optional(),
  client: appointmentClientSchema,
  internalNotes: optionalText(2000),
  /** Generated once per form by the UI: a double submit creates one appointment. */
  requestId: z.uuid().optional(),
});

/**
 * Editable state of an appointment, as last loaded by the UI.
 *
 * `date` + `time` are optional together: absent, or equal to the loaded
 * `localStartsAt` (and `startOccurrence`), the stored UTC instant is kept
 * exactly. Only a real change of time is converted from wall-clock time.
 */
export const updateAppointmentSchema = z
  .object({
    appointmentId: z.uuid(),
    expectedVersion: versionSchema,
    date: localDateSchema.optional(),
    time: startTimeSchema.optional(),
    occurrence: occurrenceInputSchema,
    serviceId: z.uuid(),
    /**
     * The answers chosen. Absent, or the same as booked, for the same
     * service: the appointment keeps its agreed price and duration. Another
     * service or other answers are priced now (absent: none).
     */
    optionChoiceIds: optionChoiceIdsSchema.optional(),
    clientId: z.uuid(),
    internalNotes: optionalText(2000),
  })
  .refine(
    (input) => (input.date === undefined) === (input.time === undefined),
    {
      message: "La date et l’heure vont ensemble.",
      path: ["time"],
    },
  );

export const appointmentStatusSchema = z.enum([
  "confirmed",
  "completed",
  "cancelled",
  "no_show",
]);

export const setAppointmentStatusSchema = z.object({
  appointmentId: z.uuid(),
  expectedVersion: versionSchema,
  status: appointmentStatusSchema,
  cancellationReason: optionalText(500),
});

export const cancelAppointmentSchema = z.object({
  appointmentId: z.uuid(),
  expectedVersion: versionSchema,
  reason: optionalText(500),
  /**
   * The customer cancels (a call, a text): what was paid online follows the
   * terms of the booking. Otherwise the professional does: all of it goes back.
   */
  requestedByClient: z.boolean().default(false),
});

// Blocks: a period (local date-times) or whole local days (inclusive).
// No ordering check on the wall-clock strings here: during the repeated
// autumn hour a valid block shows "02:30 → 02:30" (00:30Z → 01:30Z in Paris).
// Order and duration are validated on the resolved UTC instants
// (src/features/agenda/data/blocks.ts), after unchanged bounds kept theirs.
const blockPeriodSchema = z.object({
  allDay: z.literal(false),
  startsAt: localDateTimeSchema,
  endsAt: localDateTimeSchema,
  reason: optionalText(500),
});

export const blockDaysSchema = z
  .object({
    allDay: z.literal(true),
    startDate: localDateSchema,
    endDate: localDateSchema,
    reason: optionalText(500),
  })
  .refine(
    (block) =>
      !areLocalDates(block.startDate, block.endDate) ||
      (daysBetweenLocalDates(block.startDate, block.endDate) >= 0 &&
        daysBetweenLocalDates(block.startDate, block.endDate) < 366),
    { message: "Période invalide.", path: ["endDate"] },
  );

export const blockInputSchema = z.discriminatedUnion("allDay", [
  blockPeriodSchema,
  blockDaysSchema,
]);

export const createBlockSchema = blockInputSchema;

export const updateBlockSchema = z.object({
  blockId: z.uuid(),
  expectedVersion: versionSchema,
  block: blockInputSchema,
});

export const deleteBlockSchema = z.object({
  blockId: z.uuid(),
  expectedVersion: versionSchema,
});

export const searchClientsSchema = z.object({
  query: z.string().trim().min(2, "Au moins 2 caractères.").max(100),
});

export type AgendaRangeInput = z.output<typeof agendaRangeSchema>;
export type CreateAppointmentInput = z.output<typeof createAppointmentSchema>;
export type UpdateAppointmentInput = z.output<typeof updateAppointmentSchema>;
export type SetAppointmentStatusInput = z.output<
  typeof setAppointmentStatusSchema
>;
export type AppointmentStatus = z.output<typeof appointmentStatusSchema>;
export type LocalTimeOccurrence = z.output<typeof occurrenceSchema>;
export type BlockInput = z.output<typeof blockInputSchema>;
