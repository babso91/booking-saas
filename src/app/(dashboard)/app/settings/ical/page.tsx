import type { Metadata } from "next";

import { AppShell } from "@/features/agenda/components/app-shell";
import { requireReadyBusiness } from "@/features/auth/data/guards";
import { areaIdentityOf } from "@/features/dashboard/area-identity";
import { IcalFeedPanel } from "@/features/ical-feed/components/ical-feed-panel";
import {
  getBusinessIcalFeedStatus,
  type IcalFeedStatusDto,
} from "@/features/ical-feed/data/ical";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Apple Calendrier & Outlook (iCal)",
};

export default async function IcalSettingsPage() {
  const { user, business } = await requireReadyBusiness();
  const client = await createServerSupabaseClient();

  let initialStatus: IcalFeedStatusDto = {
    enabled: false,
    rotatedAt: null,
    lastFetchedAt: null,
  };

  try {
    initialStatus = await getBusinessIcalFeedStatus(client, business.id);
  } catch {
    initialStatus = { enabled: false, rotatedAt: null, lastFetchedAt: null };
  }

  const baseUrl =
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || "https://higani.com";

  return (
    <AppShell
      identity={areaIdentityOf({ user, business })}
      business={{ name: business.name, slug: business.slug }}
      current="calendar"
    >
      <IcalFeedPanel initialStatus={initialStatus} baseUrl={baseUrl} />
    </AppShell>
  );
}
