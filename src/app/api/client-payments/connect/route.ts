import { connectInputSchema } from "@/features/client-payments/contracts";
import { getBusinessContext } from "@/features/businesses/data/business-context";
import { connectAccount } from "@/features/client-payments/onboarding";
import { siteAddress } from "@/features/sharing/share";
import { getPublicEnv } from "@/lib/env/public";
import { AppException, validationException } from "@/lib/errors";
import { jsonError, jsonOk } from "@/lib/http";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
export async function POST(request: Request) {
  try {
    const origin = new URL(getPublicEnv().NEXT_PUBLIC_APP_URL).origin;
    if (request.headers.get("origin") !== origin)
      throw new AppException("forbidden");
    const client = await createServerSupabaseClient();
    const { businessId, role } = await getBusinessContext(client);
    if (role !== "owner") throw new AppException("forbidden");
    // Without a body: where the account stands now.
    const text = await request.text();
    let body: unknown = {};
    try {
      if (text) body = JSON.parse(text);
    } catch {
      throw new AppException("validation_error");
    }
    const input = connectInputSchema.safeParse(body);
    if (!input.success) throw validationException(input.error);
    const { data: business } = await client
      .from("businesses")
      .select("name, slug")
      .eq("id", businessId)
      .single()
      .throwOnError();
    return jsonOk(
      await connectAccount(
        createAdminSupabaseClient(),
        businessId,
        { name: business.name, url: siteAddress(business.slug, origin) },
        input.data,
        process.env.STRIPE_CONNECT_SECRET_KEY ?? "",
        origin,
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
