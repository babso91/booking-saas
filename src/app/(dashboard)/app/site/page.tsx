import type { Metadata } from "next";

import { requireReadyBusiness } from "@/features/auth/data/guards";
import { getPublicBusinessHours } from "@/features/businesses/data/public-business";
import { getPublicCatalog } from "@/features/catalog/data/catalog";
import {
  areaIdentityKey,
  areaIdentityOf,
} from "@/features/dashboard/area-identity";
import { showcaseOf } from "@/features/experience/catalog/model";
import { siteFontClasses } from "@/features/experience/fonts";
import { SiteStudio } from "@/features/experience/studio/site-studio";
import { ClientTermProvider } from "@/features/experience/studio/wording";
import { readPublicAddress } from "@/features/public-address/data";
import { publicReviews } from "@/features/reviews/data";
import { listSitePhotos } from "@/features/sites/data/photos";
import { getSite, getSiteVersion } from "@/features/sites/data/sites";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Mon site",
};

// Her studio (docs/SITE_PUBLISHING_CONTRACT.md): her draft, her version
// online, her photos, read as a member (RLS); her catalogue as her clients
// see it. Full screen: the preview is her site.
export default async function SiteStudioPage({
  searchParams,
}: PageProps<"/app/site">) {
  // Also checked here: the layout guard does not stop the page from being
  // rendered into the payload of its redirect response.
  const { user, business } = await requireReadyBusiness();
  const client = await createServerSupabaseClient();
  const [site, catalog, photos, hours, reviews] = await Promise.all([
    getSite(client, business.id),
    getPublicCatalog(client, business.slug),
    listSitePhotos(client, business.id),
    // Her usual hours, as her clients will read them in her infos.
    getPublicBusinessHours(client, business.slug),
    publicReviews(client, business.slug).catch(() => null),
  ]);
  // Her booking rules, summed up in the Studio's advanced settings: read
  // only by whom may change them (owner, admin), as on her Horaires page.
  const manages = business.role === "owner" || business.role === "admin";
  // Her permanent code, printed in her QR: owner or admin only (RPC).
  const publicCode = manages
    ? await readPublicAddress(client, business.id).then(
        ({ code }) => code,
        () => null,
      )
    : null;
  const settings = manages
    ? await client
        .from("business_settings")
        .select("cancellation_lead_minutes, maximum_booking_advance_days")
        .eq("business_id", business.id)
        .maybeSingle()
    : null;
  const online = site?.published
    ? await getSiteVersion(client, business.id, site.published.versionId)
    : null;

  return (
    // shortcut: « clients » for all until her choice (#177, getWordingAction)
    // reaches this branch; then read it here.
    <ClientTermProvider term="client">
      <SiteStudio
        // One studio per identity: nothing typed or read for one business
        // is ever shown, kept or saved under another.
        key={areaIdentityKey(areaIdentityOf({ user, business }))}
        site={site}
        // A business without a site yet is on Core until told otherwise.
        plan={site?.plan ?? "core"}
        online={
          online
            ? {
                config: online.config,
                number: online.number,
                publishedAt: online.publishedAt,
              }
            : null
        }
        catalog={catalog ? showcaseOf(catalog) : []}
        businessName={business.name}
        slug={business.slug}
        businessId={business.id}
        photos={photos.map((photo) => ({ id: photo.id, status: photo.status }))}
        fontClasses={siteFontClasses}
        hours={hours}
        reviews={reviews}
        // Her space links straight to « Partager » here; « naissance » shows
        // her tree being born again, as at her first publication.
        openShare={["partager", "naissance"].includes(
          String((await searchParams).ouvrir),
        )}
        publicCode={publicCode}
        bookingRules={
          settings?.data
            ? {
                horizonDays: settings.data.maximum_booking_advance_days,
                cancellationLeadMinutes:
                  settings.data.cancellation_lead_minutes,
              }
            : null
        }
      />
    </ClientTermProvider>
  );
}
