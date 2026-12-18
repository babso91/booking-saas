import { z } from "zod";

import { getBusinessContext } from "@/features/businesses/data/business-context";
import { smsSenderSchema } from "@/features/sms/contracts";
import { getSmsUsage, setSmsSender } from "@/features/sms/data";
import { validationException } from "@/lib/errors";
import { jsonError, jsonOk, readJsonBody } from "@/lib/http";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const client = await createServerSupabaseClient();
    const { businessId } = await getBusinessContext(client);
    return jsonOk(await getSmsUsage(client, businessId));
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const client = await createServerSupabaseClient();
    const { businessId } = await getBusinessContext(client);
    const parsed = z
      .strictObject({ sender: smsSenderSchema.nullable() })
      .safeParse(await readJsonBody(request));
    if (!parsed.success) throw validationException(parsed.error);
    return jsonOk(await setSmsSender(client, businessId, parsed.data.sender));
  } catch (error) {
    return jsonError(error);
  }
}
