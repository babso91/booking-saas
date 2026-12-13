import { z } from "zod";
import { businessSlugSchema } from "@/features/businesses/schemas/slug";
import { AppException, validationException } from "@/lib/errors";
import { jsonError, jsonOk } from "@/lib/http";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

const params = z.strictObject({
  slug: businessSlugSchema,
  serviceId: z.uuid(),
});
// Project the public booking terms only. No account id or admin data.
export async function GET(request: Request) {
  const query = params.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!query.success) return jsonError(validationException(query.error));
  try {
    const { slug, serviceId } = query.data;
    const { data } = await createAdminSupabaseClient()
      .rpc("client_payment_policy", { p_slug: slug, p_service_id: serviceId })
      .throwOnError();
    return data
      ? jsonOk(data)
      : jsonError(new AppException("service_not_found"));
  } catch {
    return jsonError(new AppException("booking_unavailable"));
  }
}
