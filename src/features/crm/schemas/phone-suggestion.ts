import { z } from "zod";

const instant = z.string().transform((v) => new Date(v).toISOString());

export const phoneSuggestionSchema = z.object({
  phone: z.string(),
  /** When she gave it (her booking), not the appointment's time. */
  givenAt: instant,
  source: z.enum(["appointment", "request"]),
  sourceId: z.uuid(),
  startsAt: instant,
});
export type PhoneSuggestionDto = z.output<typeof phoneSuggestionSchema>;

export const resolvePhoneSuggestionSchema = z.object({
  clientId: z.uuid(),
  sourceId: z.uuid(),
  expectedVersion: z.number().int().min(1).max(2_147_483_647),
});
export type ResolvePhoneSuggestionInput = z.output<
  typeof resolvePhoneSuggestionSchema
>;
