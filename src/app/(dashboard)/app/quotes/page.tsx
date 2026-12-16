import type { Metadata } from "next";

import { AppShell } from "@/features/agenda/components/app-shell";
import { requireReadyBusiness } from "@/features/auth/data/guards";
import { areaIdentityOf } from "@/features/dashboard/area-identity";
import { GroupQuotesStudio } from "@/features/group-quotes/components/group-quotes-studio";
import { listGroupQuotes } from "@/features/group-quotes/data";
import type { CatalogServiceOption } from "@/features/group-quotes/model";
import { listServices } from "@/features/services/data/services";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Devis & groupes",
};

export default async function GroupQuotesPage() {
  const { user, business } = await requireReadyBusiness();
  const client = await createServerSupabaseClient();

  const [services, initialQuotes] = await Promise.all([
    listServices(client, business.id).catch(() => []),
    listGroupQuotes(client, business.id).catch(() => []),
  ]);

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
      />
    </AppShell>
  );
}
