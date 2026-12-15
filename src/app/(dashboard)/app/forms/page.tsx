import type { Metadata } from "next";

import { AppShell } from "@/features/agenda/components/app-shell";
import { requireReadyBusiness } from "@/features/auth/data/guards";
import { FormsStudio } from "@/features/client-forms/components/forms-studio";
import { areaIdentityOf } from "@/features/dashboard/area-identity";

export const metadata: Metadata = {
  title: "Fiches métier & décharges",
};

export default async function FormsPage() {
  const { user, business } = await requireReadyBusiness();

  return (
    <AppShell
      identity={areaIdentityOf({ user, business })}
      business={{ name: business.name, slug: business.slug }}
      current="clients"
    >
      <FormsStudio
        key={`${user.id}:${business.id}`}
        businessName={business.name}
      />
    </AppShell>
  );
}
