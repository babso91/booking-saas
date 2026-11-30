import type { Metadata } from "next";

import { requireReadyBusiness } from "@/features/auth/data/guards";
import { siteFontClasses } from "@/features/experience/fonts";
import { SiteFrame } from "@/features/experience/studio/site-frame";

export const metadata: Metadata = {
  title: "Simulation",
  robots: { index: false, follow: false },
};

// The document of her simulation (Higani points 43, 122, 123): it shows only
// what her studio, on this same site, sends it. Outside her space's shell,
// which keeps her preferences: nothing here may write (next.config.ts).
export default async function ClientViewFramePage() {
  const { business } = await requireReadyBusiness();
  return <SiteFrame slug={business.slug} fontClasses={siteFontClasses} />;
}
