import type { NextRequest } from "next/server";
import { z } from "zod";

import {
  assertSameOrigin,
  withClientHubSession,
} from "@/features/client-hub/data/route";
import {
  appointmentIdSchema,
  businessIdSchema,
} from "@/features/client-hub/schemas/client-hub";
import type { BalanceDto } from "@/features/client-payments/contracts";
import {
  beginBalance,
  configuredConnect,
} from "@/features/client-payments/stripe";
import { AppException, validationException } from "@/lib/errors";
import { readJsonBody } from "@/lib/http";
import { databaseException } from "@/lib/supabase/errors";

type Context =
  RouteContext<"/api/client-hub/businesses/[businessId]/appointments/[appointmentId]/balance">;

const payBalanceSchema = z.strictObject({
  /** What her screen showed: another amount is refused. */
  acceptedCents: z.int().min(50).max(99_999_999),
});

async function visit(ctx: Context) {
  const params = await ctx.params;
  const businessId = businessIdSchema.safeParse(params.businessId);
  const appointmentId = appointmentIdSchema.safeParse(params.appointmentId);
  if (!businessId.success || !appointmentId.success)
    throw new AppException("client_hub_not_found");
  return { businessId: businessId.data, appointmentId: appointmentId.data };
}

// GET: what is left to pay online. Read again after paying: only the signed
// answer of Stripe moves it.
export async function GET(request: NextRequest, ctx: Context) {
  return withClientHubSession(request, async (admin, token) => {
    const { businessId, appointmentId } = await visit(ctx);
    const { data, error } = await admin.rpc("client_hub_balance", {
      p_session_token: token,
      p_business_id: businessId,
      p_appointment_id: appointmentId,
    });
    if (error) throw databaseException(error);
    return data as BalanceDto;
  });
}

// POST: opens the payment. Nothing is taken by this call.
export async function POST(request: NextRequest, ctx: Context) {
  return withClientHubSession(request, async (admin, token) => {
    assertSameOrigin(request, true);
    const { businessId, appointmentId } = await visit(ctx);
    const parsed = payBalanceSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) throw validationException(parsed.error);
    return beginBalance(
      admin,
      token,
      businessId,
      appointmentId,
      parsed.data.acceptedCents,
      configuredConnect(),
    );
  });
}
