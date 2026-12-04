import {
  checkDomain,
  httpsProbe,
  systemResolver,
} from "@/features/domains-server/verifier";
import { isAuthorizedCronRequest } from "@/lib/cron-auth";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import type { AppSupabaseClient } from "@/lib/supabase/types";

// GET|POST /api/cron/domains — checks custom domains again (DNS proof,
// certificate and routing; a lost DNS record). Hourly at deploy,
// `Authorization: Bearer $CRON_SECRET`. Without SITE_DOMAIN_TARGET, nothing.
// More domains: call it more often, or in parallel (a domain is claimed by
// one run, at most once per EVERY_SECONDS).
export const dynamic = "force-dynamic";
export const maxDuration = 60;
const BATCH = 25;
const EVERY_SECONDS = 50 * 60;
/** No new batch after this: the last one ends within maxDuration. */
const BUDGET_MS = 30_000;

async function handle(request: Request) {
  if (!isAuthorizedCronRequest(request)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const target = process.env.SITE_DOMAIN_TARGET?.trim().toLowerCase();
  if (!target) return Response.json({ data: { skipped: "not_configured" } });
  const service = createAdminSupabaseClient() as AppSupabaseClient;
  const startedAt = Date.now();
  let checked = 0;
  while (Date.now() - startedAt < BUDGET_MS) {
    const { data, error } = await service.rpc("site_domains_claim", {
      p_limit: BATCH,
      p_every_seconds: EVERY_SECONDS,
    });
    if (error) return Response.json({ error: "internal" }, { status: 500 });
    if (data.length === 0) break;
    await Promise.all(
      data.map(async (row) => {
        try {
          await checkDomain(
            { service, resolver: systemResolver, probe: httpsProbe, target },
            {
              id: row.domain_id,
              hostname: row.hostname,
              generation: row.generation,
              state: row.state,
              challenge: row.challenge,
            },
          );
          checked += 1;
        } catch {
          console.error("Domain check failed.");
        }
      }),
    );
  }
  return Response.json({ data: { checked } });
}

export const GET = handle;
export const POST = handle;
