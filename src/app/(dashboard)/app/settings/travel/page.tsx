import type { Metadata } from "next";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import { AppShell } from "@/features/agenda/components/app-shell";
import { requireReadyBusiness } from "@/features/auth/data/guards";
import { areaIdentityOf } from "@/features/dashboard/area-identity";
import { TravelSettingsEditor } from "@/features/travel-zones/components/travel-settings-editor";
import {
  DEFAULT_TRAVEL_SETTINGS,
  getBusinessTravelSettings,
} from "@/features/travel-zones/data/travel";

export const metadata: Metadata = {
  title: "Déplacements & tournées",
};

export default async function TravelSettingsPage() {
  const { user, business } = await requireReadyBusiness();
  const client = await createServerSupabaseClient();

  let initialSettings = DEFAULT_TRAVEL_SETTINGS;
  try {
    initialSettings = await getBusinessTravelSettings(client, business.id);
  } catch {
    // Graceful fallback if the migration has not been applied on the target DB yet.
    initialSettings = DEFAULT_TRAVEL_SETTINGS;
  }

  return (
    <AppShell
      identity={areaIdentityOf({ user, business })}
      business={{ name: business.name, slug: business.slug }}
      current="hours"
    >
      <TravelSettingsEditor initialSettings={initialSettings} />
    </AppShell>
  );
}
