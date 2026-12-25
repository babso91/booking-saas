import { z } from "zod";
import {
  configuredConnect,
  releaseCheckout,
} from "@/features/client-payments/stripe";
import { AppException, validationException } from "@/lib/errors";
import { jsonError, jsonOk, readJsonBody } from "@/lib/http";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

const ids = z.strictObject({ checkoutId: z.uuid(), requestId: z.uuid() });
/** She gives up paying: `released` tells whether her slot is free again. */
export async function POST(request: Request) {
  try {
    const parsed = ids.safeParse(await readJsonBody(request));
    if (!parsed.success) throw validationException(parsed.error);
    const released = await releaseCheckout(
      createAdminSupabaseClient(),
      parsed.data,
      configuredConnect(),
    );
    return jsonOk({ released });
  } catch (e) {
    return jsonError(
      e instanceof AppException && e.code !== "internal"
        ? e
        : new AppException("booking_unavailable"),
    );
  }
}
