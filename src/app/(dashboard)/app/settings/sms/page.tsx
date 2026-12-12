import type { Metadata } from "next";

import { AppShell } from "@/features/agenda/components/app-shell";
import { requireReadyBusiness } from "@/features/auth/data/guards";
import { areaIdentityOf } from "@/features/dashboard/area-identity";
import { SmsUsagePanel } from "@/features/sms-ui/components/sms-usage-panel";

export const metadata: Metadata = {
  title: "Rappels SMS & quotas",
};

export default async function SmsSettingsPage() {
  const { user, business } = await requireReadyBusiness();

  return (
    <AppShell
      identity={areaIdentityOf({ user, business })}
      business={{ name: business.name, slug: business.slug }}
      current="hours"
    >
      <SmsUsagePanel businessName={business.name} />
    </AppShell>
  );
}
