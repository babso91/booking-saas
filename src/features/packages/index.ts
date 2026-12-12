import { z } from "zod";
import type { AppSupabaseClient } from "@/lib/supabase/types";
import { databaseException } from "@/lib/supabase/errors";
const quantity = z.int().min(1).max(1000);
const title = z.string().trim().min(1).max(100);
export const issueInput = z.strictObject({
  requestId: z.uuid(),
  clientId: z.uuid(),
  serviceId: z.uuid(),
  sessions: quantity,
  title,
});
export const packageSummary = z
  .object({
    id: z.uuid(),
    serviceId: z.uuid(),
    sessions: quantity,
    title,
    remaining: z.int().nonnegative(),
  })
  .refine((p) => p.remaining <= p.sessions);
export const bookingInput = z.strictObject({
  packageId: z.uuid(),
  requestId: z.uuid(),
  startsAt: z.iso.datetime({ offset: true }),
});
export type PackageSummary = z.infer<typeof packageSummary>;

export async function issuePackage(
  client: AppSupabaseClient,
  businessId: string,
  input: z.infer<typeof issueInput>,
) {
  const p = issueInput.parse(input);
  const { data, error } = await client.rpc("package_issue", {
    p_business_id: businessId,
    p_client_id: p.clientId,
    p_service_id: p.serviceId,
    p_sessions: p.sessions,
    p_request_id: p.requestId,
    p_title: p.title,
  });
  if (error) throw databaseException(error);
  return z.uuid().parse(data);
}
export async function listPackages(
  client: AppSupabaseClient,
  businessId: string,
  clientId: string,
) {
  const { data, error } = await client.rpc("package_list", {
    p_business_id: businessId,
    p_client_id: clientId,
  });
  if (error) throw databaseException(error);
  return packageSummary.array().parse(data);
}
export async function bookSession(
  client: AppSupabaseClient,
  businessId: string,
  input: z.infer<typeof bookingInput>,
) {
  const p = bookingInput.parse(input);
  const { data, error } = await client.rpc("package_book", {
    p_business_id: businessId,
    p_package_id: p.packageId,
    p_request_id: p.requestId,
    p_starts_at: p.startsAt,
  });
  if (error?.message === "package_exhausted")
    return { status: "exhausted" as const };
  if (error) throw databaseException(error);
  return {
    status: "booked" as const,
    ...z
      .object({
        appointmentId: z.uuid(),
        remaining: z.int().nonnegative(),
        replayed: z.boolean(),
      })
      .parse(data),
  };
}
