import type { Metadata } from "next";

import { AppShell } from "@/features/agenda/components/app-shell";
import { requireReadyBusiness } from "@/features/auth/data/guards";
import { AutofillStudio } from "@/features/autofill/components/autofill-studio";
import { areaIdentityOf } from "@/features/dashboard/area-identity";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Remplissage automatique",
};

export default async function AutofillPage() {
  const { user, business } = await requireReadyBusiness();
  const supabase = await createServerSupabaseClient();
  const { data: settings } = await supabase
    .from("business_settings")
    .select("waitlist_enabled")
    .eq("business_id", business.id)
    .maybeSingle();

  return (
    <AppShell
      identity={areaIdentityOf({ user, business })}
      business={{ name: business.name, slug: business.slug }}
      current="autofill"
    >
      <AutofillStudio
        key={`${user.id}:${business.id}`}
        businessName={business.name}
        initialWaitlistEnabled={Boolean(settings?.waitlist_enabled)}
      />
    </AppShell>
  );
}
