import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { requireReadyBusiness } from "@/features/auth/data/guards";
import { areaIdentityOf } from "@/features/dashboard/area-identity";
import {
  requestedAppointment,
  requestedDay,
} from "@/features/agenda/client/requested-day";
import { hasSignatureAgenda } from "@/features/agenda/data/format-access";
import { AgendaView } from "@/features/agenda/components/agenda-view";
import { AppShell } from "@/features/agenda/components/app-shell";
import {
  getSetupProgress,
  setupComplete,
} from "@/features/businesses/data/setup-progress";
import { CONFLICT_HORIZON_MS } from "@/features/calendar/client/conflicts";
import { ConflictBanner } from "@/features/calendar/components/conflict-banner";
import { listConflicts } from "@/features/calendar/data/connection";
import { PageStopBox } from "@/features/platform-billing/components/page-stop-box";
import { readPageStop } from "@/features/platform-billing/page-stop";
import { SetupChecklist } from "@/features/onboarding/components/setup-checklist";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { readBusinessTime } from "@/lib/time/business-time";

export const metadata: Metadata = {
  title: "Agenda",
};

export default async function AgendaPage({ searchParams }: PageProps<"/app">) {
  // Also checked here: the layout guard does not stop the page from being
  // rendered into the payload of its redirect response.
  const { user, business } = await requireReadyBusiness();
  const { date, rdv, noter, focus } = await searchParams;
  const appointmentId = requestedAppointment(rdv);
  // Her day had this address before its own page: old bookmarks still lead there.
  if (focus === "jour") redirect("/app/today");
  // The business's date today, from the calendar authority (PostgreSQL).
  const client = await createServerSupabaseClient();
  const now = new Date();
  const [{ today }, progress, signature, conflicts, stop] = await Promise.all([
    readBusinessTime(client, business.id),
    // What is still to configure (services, hours), from real data.
    getSetupProgress(client, business.id),
    hasSignatureAgenda(client, business.id),
    // Only a warning: the agenda opens without it.
    listConflicts(
      { client, userId: user.id, businessId: business.id },
      {
        from: now.toISOString(),
        to: new Date(now.getTime() + CONFLICT_HORIZON_MS).toISOString(),
      },
    ).catch(() => []),
    readPageStop(business.role),
  ]);

  return (
    <AppShell
      current="agenda"
      instantRoom={appointmentId !== undefined || noter === "1"}
      identity={areaIdentityOf({ user, business })}
      business={{ name: business.name, slug: business.slug }}
    >
      {setupComplete(progress) ? null : (
        <div className="shrink-0 border-b border-line bg-paper px-4 py-3 sm:px-6">
          <SetupChecklist progress={progress} compact />
        </div>
      )}
      {/* Her agenda keeps its room: only when it is time to act. */}
      {stop && stop.urgency !== "calm" ? <PageStopBox stop={stop} /> : null}
      <ConflictBanner
        appointmentIds={[
          ...new Set(conflicts.map((item) => item.appointmentId)),
        ]}
      />
      <AgendaView
        key={business.membershipId}
        businessName={business.name}
        shareSlug={business.slug}
        formatSettings={
          signature
            ? {
                membershipId: business.membershipId,
                preferred: business.preferredAgendaFormat ?? "classic",
                slug: business.slug,
              }
            : undefined
        }
        today={today}
        initialDate={requestedDay(date)}
        initialAppointmentId={appointmentId}
        initialCreate={noter === "1"}
      />
    </AppShell>
  );
}
