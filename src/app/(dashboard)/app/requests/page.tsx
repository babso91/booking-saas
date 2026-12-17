import type { Metadata } from "next";

import { AppShell } from "@/features/agenda/components/app-shell";
import { requireReadyBusiness } from "@/features/auth/data/guards";
import { RequestsInbox } from "@/features/booking-requests/components/requests-inbox";
import { listBusinessBookingRequests } from "@/features/booking-requests/data/requests";
import type { BookingRequestDto } from "@/features/booking-requests/schemas/request";
import { areaIdentityOf } from "@/features/dashboard/area-identity";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { AppSupabaseClient } from "@/lib/supabase/types";

export const metadata: Metadata = {
  title: "Demandes à valider",
};

export default async function BookingRequestsPage() {
  const { user, business } = await requireReadyBusiness();
  const client = await createServerSupabaseClient();

  let initialRequests: BookingRequestDto[] = [];
  try {
    const admin = createAdminSupabaseClient() as AppSupabaseClient;
    initialRequests = await listBusinessBookingRequests(
      client,
      admin,
      business.id,
    );
  } catch {
    initialRequests = [];
  }

  return (
    <AppShell
      identity={areaIdentityOf({ user, business })}
      business={{ name: business.name, slug: business.slug }}
      current="agenda"
    >
      <RequestsInbox
        initialRequests={initialRequests}
        timezone={business.timezone}
      />
    </AppShell>
  );
}
