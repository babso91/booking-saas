import { checkoutSchema } from "@/features/client-payments/contracts";
import {
  beginCheckout,
  configuredConnect,
} from "@/features/client-payments/stripe";
import { trustedClientIp } from "@/lib/client-identity";
import { AppException, validationException } from "@/lib/errors";
import { jsonError, jsonOk, readJsonBody } from "@/lib/http";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
export async function POST(request: Request) {
  try {
    const ip = trustedClientIp(request);
    const parsed = checkoutSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) throw validationException(parsed.error);
    return jsonOk(
      await beginCheckout(
        createAdminSupabaseClient(),
        parsed.data,
        ip,
        configuredConnect(),
      ),
    );
  } catch (e) {
    return jsonError(
      e instanceof AppException && e.code !== "internal"
        ? e
        : new AppException("booking_unavailable"),
    );
  }
}
