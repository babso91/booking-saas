import { z } from "zod";
import type { AppSupabaseClient } from "@/lib/supabase/types";
import { databaseException } from "@/lib/supabase/errors";

const minutes = z.int().min(1).max(720);
const split = z.strictObject({
  applicationMin: minutes,
  processingMin: minutes,
  finishMin: minutes,
});
const disabled = z.strictObject({ enabled: z.literal(false) });
export const processingInput = z.union([split, disabled]);
export type ProcessingInput = z.infer<typeof processingInput>;
export const processingResult = z.union([
  split.extend({ enabled: z.literal(true) }),
  disabled,
]);
export function processingSchedule(
  input: ProcessingInput,
  duration: number,
  buffer: number,
) {
  const rule = processingInput.parse(input);
  if (
    !Number.isSafeInteger(buffer) ||
    buffer < 0 ||
    !Number.isSafeInteger(duration) ||
    duration < 1
  )
    throw new RangeError("invalid_duration");
  // Minute offsets, not wall-clock labels. Added options extend the finish.
  if ("enabled" in rule) return [{ from: 0, to: duration + buffer }];
  const restart = rule.applicationMin + rule.processingMin;
  if (restart + rule.finishMin > duration)
    throw new RangeError("invalid_duration");
  return [
    { from: 0, to: rule.applicationMin },
    { from: restart, to: duration + buffer },
  ];
}
export async function serviceProcessing(
  client: AppSupabaseClient,
  businessId: string,
  serviceId: string,
  input?: ProcessingInput,
) {
  const { data, error } = await client.rpc("service_processing", {
    p_business_id: businessId,
    p_service_id: serviceId,
    p_phases: input === undefined ? undefined : processingInput.parse(input),
  });
  if (error) throw databaseException(error);
  return processingResult.parse(data);
}
