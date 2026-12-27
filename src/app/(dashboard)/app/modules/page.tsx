import type { Metadata } from "next";

import { AppShell } from "@/features/agenda/components/app-shell";
import { requireReadyBusiness } from "@/features/auth/data/guards";
import { areaIdentityOf } from "@/features/dashboard/area-identity";
import { ModulesHub } from "@/features/modules-hub/components/modules-hub";

export const metadata: Metadata = {
  title: "Mes modules par métier",
};

export default async function ModulesHubPage() {
  const { user, business } = await requireReadyBusiness();

  return (
    <AppShell
      identity={areaIdentityOf({ user, business })}
      business={{ name: business.name, slug: business.slug }}
      current="services"
    >
      <ModulesHub />
    </AppShell>
  );
}
