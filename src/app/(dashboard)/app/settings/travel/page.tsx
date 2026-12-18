import type { Metadata } from "next";

import { AppShell } from "@/features/agenda/components/app-shell";
import { requireReadyBusiness } from "@/features/auth/data/guards";
import { areaIdentityOf } from "@/features/dashboard/area-identity";
import { listServices } from "@/features/services/data/services";
import {
  TravelSettingsEditor,
  type TravelServiceItem,
} from "@/features/travel-zones/components/travel-settings-editor";
import {
  DEFAULT_TRAVEL_SETTINGS,
  getBusinessTravelSettings,
} from "@/features/travel-zones/data/travel";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Déplacements",
};

export default async function TravelSettingsPage() {
  const { user, business } = await requireReadyBusiness();
  const client = await createServerSupabaseClient();

  const [initialSettings, services] = await Promise.all([
    getBusinessTravelSettings(client, business.id).catch(
      () => DEFAULT_TRAVEL_SETTINGS,
    ),
    listServices(client, business.id).catch(() => []),
  ]);

  const initialServices: TravelServiceItem[] = services.map((service) => ({
    id: service.id,
    name: service.name,
    active: service.active,
    isMobile: Boolean(service.isMobile),
  }));

  return (
    <AppShell
      identity={areaIdentityOf({ user, business })}
      business={{ name: business.name, slug: business.slug }}
      current="travel"
    >
      <TravelSettingsEditor
        initialSettings={initialSettings}
        initialServices={initialServices}
      />
    </AppShell>
  );
}
