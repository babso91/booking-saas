import type { Metadata } from "next";

import { AppShell } from "@/features/agenda/components/app-shell";
import { requireReadyBusiness } from "@/features/auth/data/guards";
import { areaIdentityOf } from "@/features/dashboard/area-identity";
import { OnboardingKitView } from "@/features/onboarding-kit/components/onboarding-kit-view";
import type { OnboardingSnapshot } from "@/features/onboarding-kit/lib/checklist";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Démarrage rapide & kit partage",
};

export default async function OnboardingKitPage() {
  const { user, business } = await requireReadyBusiness();
  const client = await createServerSupabaseClient();

  const [servicesRes, hoursRes, clientsRes] = await Promise.all([
    client
      .from("services")
      .select("id", { count: "exact", head: true })
      .eq("business_id", business.id)
      .eq("active", true),
    client
      .from("business_hours")
      .select("id", { count: "exact", head: true })
      .eq("business_id", business.id),
    client
      .from("clients")
      .select("id", { count: "exact", head: true })
      .eq("business_id", business.id),
  ]);

  const snapshot: OnboardingSnapshot = {
    activeServicesCount: servicesRes.count ?? 0,
    weeklyHoursCount: hoursRes.count ?? 0,
    clientsCount: clientsRes.count ?? 0,
    sitePublished: Boolean(business.slug),
    calendarConnected: false,
  };

  const baseUrl =
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || "https://higani.com";
  const bookingUrl = `${baseUrl}/b/${business.slug}`;

  return (
    <AppShell
      identity={areaIdentityOf({ user, business })}
      business={{ name: business.name, slug: business.slug }}
      current="site"
    >
      <OnboardingKitView
        businessName={business.name}
        bookingUrl={bookingUrl}
        snapshot={snapshot}
      />
    </AppShell>
  );
}
