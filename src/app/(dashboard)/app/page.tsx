import { loadRenderedAppearance } from "@/features/appearance/server/area-appearance";
import type { Metadata } from "next";

import { requireReadyBusiness } from "@/features/auth/data/guards";
import { areaIdentityOf } from "@/features/dashboard/area-identity";
import {
  requestedAppointment,
  requestedDay,
  requestedTime,
} from "@/features/agenda/client/requested-day";
import { hasSignatureAgenda } from "@/features/agenda/data/format-access";
import { AgendaView } from "@/features/agenda/components/agenda-view";
import { AppShell } from "@/features/agenda/components/app-shell";
import {
  getSetupProgress,
  setupComplete,
} from "@/features/businesses/data/setup-progress";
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
  const { date, rdv, noter, focus, heure } = await searchParams;
  const appointmentId = requestedAppointment(rdv);
  const todayRoom =
    focus === "jour" && (await loadRenderedAppearance()).style === "classique";
  // The business's date today, from the calendar authority (PostgreSQL).
  const client = await createServerSupabaseClient();
  const [{ today }, progress, signature] = await Promise.all([
    readBusinessTime(client, business.id),
    // What is still to configure (services, hours), from real data.
    getSetupProgress(client, business.id),
    hasSignatureAgenda(client, business.id),
  ]);

  return (
    <AppShell
      current={todayRoom ? "today" : "agenda"}
      instantRoom={appointmentId !== undefined || noter === "1"}
      identity={areaIdentityOf({ user, business })}
      business={{ name: business.name, slug: business.slug }}
    >
      {setupComplete(progress) ? null : (
        <div className="shrink-0 border-b border-line bg-paper px-4 py-3 sm:px-6">
          <SetupChecklist progress={progress} compact />
        </div>
      )}
      <AgendaView
        key={business.membershipId + (todayRoom ? "/today" : "/agenda")}
        todayRoom={todayRoom}
        firstName={user.firstName}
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
        initialCreateTime={noter === "1" ? requestedTime(heure) : undefined}
      />
    </AppShell>
  );
}
