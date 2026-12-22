import type { Metadata } from "next";

import { requireReadyBusiness } from "@/features/auth/data/guards";
import { getPublicBusinessHours } from "@/features/businesses/data/public-business";
import { areaIdentityOf } from "@/features/dashboard/area-identity";
import { AppShell } from "@/features/agenda/components/app-shell";
import { renderConfigOf } from "@/features/experience/engine/from-site";
import { ensureReadable } from "@/features/experience/engine/harmony";
import { sampleSite } from "@/features/experience/fixtures/sample-sites";
import { effective } from "@/features/experience/studio/plans";
import {
  ServicesManager,
  type SitePreview,
} from "@/features/services/components/services-manager";
import { getSite } from "@/features/sites/data/sites";
import { getBusinessTravelSettings } from "@/features/travel-zones/data/travel";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Prestations",
};

/** Her page, to preview a service on it (Higani 43). Never blocks her list. */
async function sitePreview(business: {
  id: string;
  slug: string;
  name: string;
}): Promise<SitePreview | null> {
  try {
    const client = await createServerSupabaseClient();
    const [site, hours] = await Promise.all([
      getSite(client, business.id),
      getPublicBusinessHours(client, business.slug),
    ]);
    // No draft yet: an example in her name, said as such.
    const example = sampleSite("mila");
    const config = renderConfigOf(
      site?.config ?? {
        ...example,
        brand: { ...example.brand, name: business.name },
      },
    );
    return {
      config: ensureReadable(effective(config, site?.plan ?? "core")),
      hours,
      started: Boolean(site?.config),
    };
  } catch {
    return null;
  }
}

async function travelModeEnabled(businessId: string): Promise<boolean> {
  try {
    const client = await createServerSupabaseClient();
    const settings = await getBusinessTravelSettings(client, businessId);
    return settings.enabled;
  } catch {
    return false;
  }
}

export default async function ServicesPage() {
  // Also checked here: the layout guard does not stop the page from being
  // rendered into the payload of its redirect response.
  const { user, business } = await requireReadyBusiness();
  const [site, travelEnabled] = await Promise.all([
    sitePreview(business),
    travelModeEnabled(business.id),
  ]);

  return (
    <AppShell
      identity={areaIdentityOf({ user, business })}
      business={{ name: business.name, slug: business.slug }}
      current="services"
    >
      {/* Drafts belong to this identity, from the server session only. */}
      <ServicesManager
        scope={{ userId: user.id, businessId: business.id }}
        slug={business.slug}
        site={site}
        travelEnabled={travelEnabled}
      />
    </AppShell>
  );
}
