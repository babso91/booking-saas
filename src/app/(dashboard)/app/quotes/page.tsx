import type { Metadata } from "next";

import { AppShell } from "@/features/agenda/components/app-shell";
import { requireReadyBusiness } from "@/features/auth/data/guards";
import { areaIdentityOf } from "@/features/dashboard/area-identity";
import { GroupQuotesStudio } from "@/features/group-quotes/components/group-quotes-studio";

export const metadata: Metadata = {
  title: "Devis & groupes",
};

export default async function GroupQuotesPage() {
  const { user, business } = await requireReadyBusiness();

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
      />
    </AppShell>
  );
}
