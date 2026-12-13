import { z } from "zod";
import { AppException, validationException } from "@/lib/errors";
import { jsonError, jsonOk, readJsonBody } from "@/lib/http";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

const params = z.strictObject({ checkoutId: z.uuid(), requestId: z.uuid() });
// Keep both random identifiers out of browser history and access logs.
export async function POST(request: Request) {
  try {
    const query = params.safeParse(await readJsonBody(request));
    if (!query.success) return jsonError(validationException(query.error));
    const { checkoutId, requestId } = query.data;
    const { data } = await createAdminSupabaseClient()
      .rpc("client_checkout_status", {
        p_id: checkoutId,
        p_request_id: requestId,
      })
      .throwOnError();
    return data ? jsonOk(data) : jsonError(new AppException("not_found"));
  } catch (e) {
    return jsonError(
      e instanceof AppException && e.code === "validation_error"
        ? e
        : new AppException("booking_unavailable"),
    );
  }
}
