import type { Metadata } from "next";

import { AppShell } from "@/features/agenda/components/app-shell";
import { requireReadyBusiness } from "@/features/auth/data/guards";
import { RequestsInbox } from "@/features/booking-requests/components/requests-inbox";
import { listBusinessBookingRequests } from "@/features/booking-requests/data/requests";
import { areaIdentityOf } from "@/features/dashboard/area-identity";
import { readBusinessToday } from "@/lib/time/business-time";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { AppSupabaseClient } from "@/lib/supabase/types";

export const metadata: Metadata = {
  title: "Demandes à valider",
};

export default async function BookingRequestsPage() {
  const { user, business } = await requireReadyBusiness();
  const client = await createServerSupabaseClient();

  const [initialRequests, today] = await Promise.all([
    listBusinessBookingRequests(
      client,
      createAdminSupabaseClient() as AppSupabaseClient,
      business.id,
    ),
    readBusinessToday(client, business.id),
  ]);

  return (
    <AppShell
      identity={areaIdentityOf({ user, business })}
      business={{ name: business.name, slug: business.slug }}
      current="requests"
    >
      <RequestsInbox
        initialRequests={initialRequests}
        timezone={business.timezone}
        now={Date.parse(today.now)}
      />
    </AppShell>
  );
}
