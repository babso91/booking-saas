import { z } from "zod";
import { withClientHubSession } from "@/features/client-hub/data/route";
import { AppException } from "@/lib/errors";
import { databaseException } from "@/lib/supabase/errors";

const params = z.object({
  businessId: z.uuid(),
  appointmentId: z.uuid(),
  kind: z.enum(["deposit", "visit"]),
});
export async function GET(request: Request) {
  return withClientHubSession(request, async (admin, token) => {
    const query = params.safeParse(
      Object.fromEntries(new URL(request.url).searchParams),
    );
    if (!query.success) throw new AppException("validation_error");
    const { businessId, appointmentId, kind } = query.data;
    const { data, error } = await admin.rpc("client_hub_receipt", {
      p_session_token: token,
      p_business_id: businessId,
      p_appointment_id: appointmentId,
      p_kind: kind,
    });
    if (error) throw databaseException(error);
    if (!data) throw new AppException("client_hub_not_found");
    return data;
  });
}
