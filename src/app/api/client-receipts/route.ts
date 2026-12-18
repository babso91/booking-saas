import { z } from "zod";
import { currentSessionState } from "@/features/auth/data/guards";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const params = z.object({
  appointment: z.uuid(),
  kind: z.enum(["visit", "deposit"]),
  id: z.uuid(),
});
const file = z.object({
  id: z.uuid(),
  state: z.literal("ready"),
  base64: z.string().min(1),
});
const privateHeaders = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};
const unavailable = () =>
  new Response("Document indisponible.", {
    status: 404,
    headers: privateHeaders,
  });

export async function GET(request: Request) {
  const query = params.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!query.success) return unavailable();
  const session = await currentSessionState();
  if (session.status !== "ready" || session.business.role !== "owner")
    return unavailable();
  const db = await createServerSupabaseClient();
  const { data, error } = await db.rpc("receipt_read", {
    p_business_id: session.business.id,
    p_appointment_id: query.data.appointment,
    p_kind: query.data.kind,
  });
  if (error)
    return new Response("Lecture impossible. Réessaie dans un instant.", {
      status: 503,
      headers: privateHeaders,
    });
  const pdf = file.safeParse(data);
  if (!pdf.success || pdf.data.id !== query.data.id) return unavailable();
  return new Response(Buffer.from(pdf.data.base64, "base64"), {
    headers: {
      ...privateHeaders,
      "Content-Type": "application/pdf",
      "Content-Disposition":
        'attachment; filename="document-' + pdf.data.id + '.pdf"',
    },
  });
}
