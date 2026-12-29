import type { Metadata, Route } from "next";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";

import {
  getPublicBusiness,
  getPublicBusinessHours,
  isBookingPaused,
} from "@/features/businesses/data/public-business";
import { businessSlugSchema } from "@/features/businesses/schemas/slug";
import { getNextSlots } from "@/features/availability/data/slots";
import { getPublicCatalog } from "@/features/catalog/data/catalog";
import {
  linkedService,
  SERVICE_LINK_PARAM,
} from "@/features/catalog/service-link";
import { showcaseOf } from "@/features/experience/catalog/model";
import { siteFontClasses } from "@/features/experience/fonts";
import { MiniSite } from "@/features/experience/mini-site";
import { publicPhotoBase, publicView } from "@/features/experience/published";
import {
  jsonForScript,
  localBusinessData,
  shareDescription,
} from "@/features/experience/share";
import { getEmailTransport } from "@/features/notifications/transport";
import { PublicBooking } from "@/features/public-booking/components/public-booking";
import { getPublishedSite } from "@/features/sites/data/sites";
import { publicReviews } from "@/features/reviews/data";
import { sectionTitle } from "@/features/sites/presentation";
import { OwnVisitNotice } from "@/features/public-booking/components/booking-mode";
import { readPublicClientsWord } from "@/features/wording/data";
import { CLIENT, reviewsTitle } from "@/features/wording/model";
import { ReviewsSection } from "@/features/reviews/reviews-section";
import { getPublicTravelConfig } from "@/features/travel-zones/data/travel";
import { connectPublishableKey } from "@/lib/env/public";
import { publicSitesIndexable } from "@/lib/env/server";
import { AppException } from "@/lib/errors";
import { createPublicSupabaseClient } from "@/lib/supabase/public";

// The public page of one business. Its profile and its catalogue are read
// like GET /api/public/businesses/:slug does (same public RPCs,
// session-less, nothing private): categories, bookable services and their
// options, as get_public_catalog projects them. Availability, quotes and
// booking go through the public routes from the browser.
//
// With a published mini-site: her site, as her clients see it (publicView),
// with the same catalogue and the same booking (options included). Without
// one: the booking page, as before. A draft is never read here.
const readPublicPage = cache(async (slug: string) => {
  const parsed = businessSlugSchema.safeParse(slug);
  if (!parsed.success) return null;
  const client = createPublicSupabaseClient();
  const business = await getPublicBusiness(client, parsed.data);
  if (!business) return null;
  const [catalog, site, travelConfig, paused] = await Promise.all([
    getPublicCatalog(client, parsed.data),
    getPublishedSite(client, parsed.data).catch((error: unknown) => {
      if (error instanceof AppException && error.code === "site_not_published")
        return null;
      throw error;
    }),
    getPublicTravelConfig(client, parsed.data).catch((error: unknown) => {
      console.warn("Public travel config unavailable", error);
      return null;
    }),
    // The server refuses the booking anyway: never a broken page.
    isBookingPaused(client, parsed.data).catch(() => false),
  ]);
  if (!catalog) return null;
  // Her usual hours, for her site's "Infos pratiques" only.
  const [hours, nextSlots] = site
    ? await Promise.all([
        getPublicBusinessHours(client, parsed.data),
        // Her next slots (Higani point 2): a hint, never a broken page.
        paused
          ? null
          : getNextSlots(client, parsed.data).catch((error: unknown) => {
              console.error("Next slots unavailable", error);
              return null;
            }),
      ])
    : [[], null];
  return {
    // Without e-mails a request could be neither confirmed nor answered.
    business: {
      ...business,
      waitlistEnabled: business.waitlistEnabled && getEmailTransport() !== null,
    },
    catalog,
    site,
    hours,
    nextSlots,
    travelConfig,
    paused,
  };
});

/** The app's origin, read at run time (one build, several origins). */
function appOrigin() {
  try {
    return new URL(process.env.NEXT_PUBLIC_APP_URL ?? "");
  } catch {
    return undefined;
  }
}

/** Her page in a shared link and a search engine (Higani 26, 27). */
function shareOf(
  page: NonNullable<Awaited<ReturnType<typeof readPublicPage>>>,
) {
  const { business, site } = page;
  const config = site ? publicView(site) : null;
  // The name her site shows (her Studio's), else her business's.
  const name = config?.brand.name.trim() || business.name;
  return {
    config,
    name,
    // Her name alone: her page is hers, not the product's.
    title: config ? name : `Réserver chez ${name}`,
    description: shareDescription({
      name,
      config,
      description: business.description,
      location: business.location,
    }),
    path: `/b/${business.slug}`,
  };
}

export async function generateMetadata({
  params,
}: PageProps<"/b/[slug]">): Promise<Metadata> {
  const page = await readPublicPage((await params).slug);
  if (!page) return { title: "Réservation", robots: { index: false } };
  const { config, name, title, description, path } = shareOf(page);
  return {
    metadataBase: appOrigin(),
    title: { absolute: title },
    description,
    alternates: { canonical: path },
    // The image is opengraph-image.tsx, next to this page.
    openGraph: {
      type: "website",
      locale: "fr_FR",
      url: path,
      siteName: name,
      title,
      description,
    },
    twitter: { card: "summary_large_image", title, description },
    // Only a site she published, unless she refused, and only where indexing
    // is turned on.
    robots: {
      index: config !== null && !config.unlisted && publicSitesIndexable(),
    },
  };
}

export default async function PublicBookingPage({
  params,
  searchParams,
}: PageProps<"/b/[slug]">) {
  const { slug } = await params;
  const page = await readPublicPage(slug);
  if (!page) notFound();
  // One of her former addresses: to the current one, the link's query kept.
  if (businessSlugSchema.parse(slug) !== page.business.slug) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries((await searchParams) ?? {})) {
      for (const item of [value ?? []].flat()) query.append(key, item);
    }
    redirect(
      `/b/${page.business.slug}${query.size ? `?${query}` : ""}` as Route,
    );
  }
  // A direct link to one of her services (point 29): its booking opens.
  const asked = (await searchParams)[SERVICE_LINK_PARAM];
  const linked = linkedService(
    page.catalog.groups.flatMap((group) => group.services),
    typeof asked === "string" ? asked : undefined,
  );
  const client = createPublicSupabaseClient();
  const [reviewPage, clients] = await Promise.all([
    publicReviews(client, page.business.slug).catch(() => null),
    readPublicClientsWord(client, page.business.slug).catch(() => CLIENT.many),
  ]);
  const { config, name, description, path } = shareOf(page);
  const reviews = (
    <ReviewsSection
      key={page.business.slug}
      slug={page.business.slug}
      title={sectionTitle(
        config?.presentation,
        "reviews",
        reviewsTitle(clients),
      )}
      initial={reviewPage}
      folded={Boolean(config?.foldReviews)}
    />
  );

  // None yet: not one of her sections, nor in her menu (Higani point 23).
  const empty = reviewPage?.count === 0;

  if (config) {
    const origin = appOrigin()?.origin ?? "";
    const cover = config.content.cover;
    const data = localBusinessData({
      name,
      description,
      url: `${origin}${path}`,
      // Her cover as her public photos serve it (none: no image).
      image: cover
        ? `${origin}${publicPhotoBase(page.business.slug)}/${cover}/1200`
        : undefined,
      config,
      hours: page.hours,
    });
    return (
      <>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonForScript(data) }}
        />
        <OwnVisitNotice />
        <MiniSite
          reviews={empty ? undefined : reviews}
          config={config}
          catalog={showcaseOf(page.catalog)}
          photoBase={publicPhotoBase(page.business.slug)}
          // The same booking as her booking page: her catalogue, options
          // included, priced and timed by the server.
          booking={{
            business: page.business,
            catalog: page.catalog,
            travelConfig: page.travelConfig,
            cardKey: connectPublishableKey(),
            paused: page.paused,
          }}
          hours={page.hours}
          nextSlots={page.nextSlots}
          fontClasses={siteFontClasses}
          openService={linked?.id}
        />
        {empty ? reviews : null}
      </>
    );
  }

  return (
    <>
      <OwnVisitNotice />
      <PublicBooking
        business={page.business}
        catalog={page.catalog}
        travelConfig={page.travelConfig}
        cardKey={connectPublishableKey()}
        paused={page.paused}
        initialServiceId={linked?.id}
      />
      {reviews}
    </>
  );
}
