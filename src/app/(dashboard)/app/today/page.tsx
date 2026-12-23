import type { Metadata } from "next";

import { AppShell } from "@/features/agenda/components/app-shell";
import { loadRenderedAppearance } from "@/features/appearance/server/area-appearance";
import { requireReadyBusiness } from "@/features/auth/data/guards";
import { areaIdentityOf } from "@/features/dashboard/area-identity";
import { CarnetToday } from "@/features/dashboard/carnet/carnet-today";
import { ClassiqueToday } from "@/features/dashboard/classique/classique-today";
import { readTodayWeek } from "@/features/dashboard/data/today-week";
import { StudioToday } from "@/features/dashboard/components/studio-today";
import { EcrinToday } from "@/features/dashboard/ecrin/ecrin-today";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { readBusinessToday } from "@/lib/time/business-time";

export const metadata: Metadata = {
  title: "Aujourd’hui",
};

// "Aujourd’hui": her day at a glance, drawn by her style.
export default async function TodayPage() {
  // Also checked here: the layout guard does not stop the page from being
  // rendered into the payload of its redirect response.
  const { user, business } = await requireReadyBusiness();
  const appearance = await loadRenderedAppearance();

  // Today and now, from the calendar authority (PostgreSQL); then the week
  // around it, read exactly as the agenda reads it, buffers from the day
  // before included (RLS: members only).
  const client = await createServerSupabaseClient();
  const today = await readBusinessToday(client, business.id);
  const agenda = await readTodayWeek(
    client,
    { businessId: business.id, timezone: business.timezone },
    today.date,
  );

  return (
    <AppShell
      identity={areaIdentityOf({ user, business })}
      business={{ name: business.name, slug: business.slug }}
      current="today"
    >
      {appearance.style === "carnet" ? (
        <CarnetToday
          firstName={user.firstName}
          agenda={agenda}
          date={today.date}
          serverNow={Date.parse(today.now)}
        />
      ) : appearance.style === "ecrin" ? (
        <EcrinToday
          firstName={user.firstName}
          agenda={agenda}
          date={today.date}
          serverNow={Date.parse(today.now)}
        />
      ) : appearance.style === "classique" ? (
        <ClassiqueToday
          firstName={user.firstName}
          agenda={agenda}
          date={today.date}
          serverNow={Date.parse(today.now)}
        />
      ) : (
        <StudioToday
          firstName={user.firstName}
          agenda={agenda}
          date={today.date}
          serverNow={Date.parse(today.now)}
        />
      )}
    </AppShell>
  );
}
