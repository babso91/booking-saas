import { z } from "zod";

// Mirrors Codex PR #197 (`src/features/packages/index.ts` and
// `src/features/availability/processing.ts`) without colliding on file paths.
export const packageIssueInputSchema = z.strictObject({
  requestId: z.uuid(),
  clientId: z.uuid(),
  serviceId: z.uuid(),
  sessions: z.int().min(1, "Minimum 1 séance.").max(1000),
  title: z
    .string()
    .trim()
    .min(1, "Le titre du carnet est obligatoire.")
    .max(100, "100 caractères maximum."),
});

export type PackageIssueInput = z.infer<typeof packageIssueInputSchema>;

export const packageSummarySchema = z
  .object({
    id: z.uuid(),
    serviceId: z.uuid(),
    sessions: z.int().min(1).max(1000),
    title: z.string().trim().min(1).max(100),
    remaining: z.int().nonnegative(),
  })
  .refine((p) => p.remaining <= p.sessions);

export type PackageSummaryDto = z.infer<typeof packageSummarySchema>;

export const processingPhasesSchema = z.strictObject({
  applicationMin: z.int().min(1, "Minimum 1 min.").max(720),
  processingMin: z.int().min(1, "Minimum 1 min.").max(720),
  finishMin: z.int().min(1, "Minimum 1 min.").max(720),
});

export type ProcessingPhases = z.infer<typeof processingPhasesSchema>;

export type TimelineSegment = {
  kind: "busy_application" | "free_processing" | "busy_finish";
  label: string;
  minutes: number;
  widthPercent: number;
};

/**
 * Validates and splits a service duration into visual segments for the
 * hair/beauty processing-time editor. Returns null when phases exceed duration.
 */
export function buildProcessingTimeline(
  durationMinutes: number,
  phases: ProcessingPhases,
): TimelineSegment[] | null {
  const parsed = processingPhasesSchema.safeParse(phases);
  if (!parsed.success || durationMinutes <= 0) return null;

  const { applicationMin, processingMin, finishMin } = parsed.data;
  const totalSplit = applicationMin + processingMin + finishMin;
  // Matches Codex PR #197 invariant: application + processing + finish === duration.
  if (totalSplit !== durationMinutes) return null;

  const appPct = Math.round((applicationMin / durationMinutes) * 100);
  const procPct = Math.round((processingMin / durationMinutes) * 100);

  return [
    {
      kind: "busy_application",
      label: `Application (${applicationMin} min)`,
      minutes: applicationMin,
      widthPercent: appPct,
    },
    {
      kind: "free_processing",
      label: `Pose libre (${processingMin} min)`,
      minutes: processingMin,
      widthPercent: procPct,
    },
    {
      kind: "busy_finish",
      label: `Finition (${finishMin} min)`,
      minutes: finishMin,
      widthPercent: Math.max(0, 100 - appPct - procPct),
    },
  ];
}
