import "server-only";
import { z } from "zod";
import type { AppSupabaseClient } from "@/lib/supabase/types";
import { snapshot } from "./document";
import { renderPdf } from "./pdf";

const claim = z.object({ id: z.uuid(), lease: z.uuid(), payload: snapshot });
export async function generateDocuments(admin: AppSupabaseClient, limit = 10) {
  let stored = 0,
    failed = 0;
  for (let i = 0; i < limit; i++) {
    const next = await admin.rpc("client_document_claim").throwOnError();
    if (!next.data) break;
    try {
      const { id, lease, payload } = claim.parse(next.data);
      const bytes = await renderPdf(id, payload);
      const saved = await admin
        .rpc("client_document_store", {
          p_id: id,
          p_lease: lease,
          p_base64: Buffer.from(bytes).toString("base64"),
        })
        .throwOnError();
      if (saved.data) stored++;
      else failed++;
    } catch {
      failed++;
    }
  }
  return { stored, failed };
}
