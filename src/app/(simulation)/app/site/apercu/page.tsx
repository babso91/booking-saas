import type { Metadata } from "next";

import { requireReadyBusiness } from "@/features/auth/data/guards";
import { siteFontClasses } from "@/features/experience/fonts";
import { SiteFrame } from "@/features/experience/studio/site-frame";
import { ClientTermProvider } from "@/features/experience/studio/wording";
import { readClientTerm } from "@/features/wording/data";
import { CLIENT } from "@/features/wording/model";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Simulation",
  robots: { index: false, follow: false },
};

// The document of her simulation (Higani points 43, 122, 123): it shows only
// what her studio, on this same site, sends it. Outside her space's shell,
// which keeps her preferences: nothing here may write (next.config.ts).
export default async function ClientViewFramePage() {
  const { business } = await requireReadyBusiness();
  const term = await createServerSupabaseClient()
    .then((client) => readClientTerm(client, business.id))
    .catch(() => CLIENT);
  return (
    <ClientTermProvider term={term}>
      <SiteFrame slug={business.slug} fontClasses={siteFontClasses} />
    </ClientTermProvider>
  );
}
