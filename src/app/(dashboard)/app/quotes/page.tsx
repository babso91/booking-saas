import type { Metadata } from "next";

import { AppShell } from "@/features/agenda/components/app-shell";
import { requireReadyBusiness } from "@/features/auth/data/guards";
import { areaIdentityOf } from "@/features/dashboard/area-identity";
import { GroupQuotesStudio } from "@/features/group-quotes/components/group-quotes-studio";
import { listGroupQuotes } from "@/features/group-quotes/data";
import type {
  CatalogServiceOption,
  GroupQuoteDto,
} from "@/features/group-quotes/model";
import { listServices } from "@/features/services/data/services";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Devis & groupes",
};

export default async function GroupQuotesPage() {
  const { user, business } = await requireReadyBusiness();
  const client = await createServerSupabaseClient();

  const [servicesResult, quotesResult] = await Promise.allSettled([
    listServices(client, business.id),
    listGroupQuotes(client, business.id),
  ]);

  let catalogLoadError = false;
  let services: Awaited<ReturnType<typeof listServices>> = [];
  if (servicesResult.status === "fulfilled") {
    services = servicesResult.value;
  } else {
    catalogLoadError = true;
    console.error("Failed to load catalog services for quotes page", {
      businessId: business.id,
      error: servicesResult.reason,
    });
  }

  let quotesLoadError = false;
  let initialQuotes: GroupQuoteDto[] = [];
  if (quotesResult.status === "fulfilled") {
    initialQuotes = quotesResult.value;
  } else {
    quotesLoadError = true;
    console.error("Failed to load group quotes list", {
      businessId: business.id,
      error: quotesResult.reason,
    });
  }

  const catalogServices: CatalogServiceOption[] = services
    .filter((s) => s.active)
    .map((s) => ({
      id: s.id,
      name: s.name,
      priceCents: s.priceCents,
      durationMinutes: s.durationMinutes,
    }));

  return (
    <AppShell
      identity={areaIdentityOf({ user, business })}
      business={{ name: business.name, slug: business.slug }}
      current="services"
    >
      <GroupQuotesStudio
        key={`${user.id}:${business.id}`}
        businessName={business.name}
        businessSlug={business.slug}
        catalogServices={catalogServices}
        initialQuotes={initialQuotes}
        catalogLoadError={catalogLoadError}
        quotesLoadError={quotesLoadError}
      />
    </AppShell>
  );
}
