import type { Metadata } from "next";

import { AppShell } from "@/features/agenda/components/app-shell";
import { requireReadyBusiness } from "@/features/auth/data/guards";
import { CrmImportClient } from "@/features/crm-import-server/components/crm-import-client";
import { areaIdentityOf } from "@/features/dashboard/area-identity";

export const metadata: Metadata = {
  title: "Importer vos clients",
};

export default async function CrmImportPage() {
  const { user, business } = await requireReadyBusiness();

  return (
    <AppShell
      identity={areaIdentityOf({ user, business })}
      business={{ name: business.name, slug: business.slug }}
      current="clients"
    >
      <CrmImportClient />
    </AppShell>
  );
}
