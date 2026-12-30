import type { Metadata } from "next";

import { AppShell } from "@/features/agenda/components/app-shell";
import { loadRenderedAppearance } from "@/features/appearance/server/area-appearance";
import { requireReadyBusiness } from "@/features/auth/data/guards";
import { areaIdentityOf } from "@/features/dashboard/area-identity";
import { CarnetToday } from "@/features/dashboard/carnet/carnet-today";
import { RequestsWaiting } from "@/features/booking-requests/components/requests-waiting";
import { countWaitingRequests } from "@/features/booking-requests/data/requests";
import { ClassiqueToday } from "@/features/dashboard/classique/classique-today";
import { readTodayWeek } from "@/features/dashboard/data/today-week";
import { StudioToday } from "@/features/dashboard/components/studio-today";
import { EcrinToday } from "@/features/dashboard/ecrin/ecrin-today";
import { TodayMoney } from "@/features/money/components/today-money";
import { PageStopBox } from "@/features/platform-billing/components/page-stop-box";
import { readPageStop } from "@/features/platform-billing/page-stop";
import { readMoneyBook } from "@/features/money/data";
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
  const [agenda, book, stop, waiting] = await Promise.all([
    readTodayWeek(
      client,
      { businessId: business.id, timezone: business.timezone },
      today.date,
    ),
    // Her day never waits on it: a teammate, or a failure, has no money line.
    readMoneyBook(client, business.id).catch(() => null),
    readPageStop(business.role),
    countWaitingRequests(client, business.id).catch(() => 0),
  ]);
  const money = book ? <TodayMoney {...book} /> : null;

  return (
    <AppShell
      identity={areaIdentityOf({ user, business })}
      business={{ name: business.name, slug: business.slug }}
      current="today"
    >
      {stop ? <PageStopBox stop={stop} /> : null}
      {waiting ? <RequestsWaiting count={waiting} /> : null}
      {appearance.style === "carnet" ? (
        <CarnetToday
          firstName={user.firstName}
          agenda={agenda}
          date={today.date}
          serverNow={Date.parse(today.now)}
          money={money}
        />
      ) : appearance.style === "ecrin" ? (
        <EcrinToday
          firstName={user.firstName}
          agenda={agenda}
          date={today.date}
          serverNow={Date.parse(today.now)}
          money={money}
        />
      ) : appearance.style === "classique" ? (
        <ClassiqueToday
          firstName={user.firstName}
          agenda={agenda}
          date={today.date}
          serverNow={Date.parse(today.now)}
          money={money}
        />
      ) : (
        <StudioToday
          firstName={user.firstName}
          agenda={agenda}
          date={today.date}
          serverNow={Date.parse(today.now)}
          money={money}
        />
      )}
    </AppShell>
  );
}
