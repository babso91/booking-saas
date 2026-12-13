import type { Metadata } from "next";

import { AppShell } from "@/features/agenda/components/app-shell";
import { requireReadyBusiness } from "@/features/auth/data/guards";
import { areaIdentityOf } from "@/features/dashboard/area-identity";
import {
  PackagesProcessingStudio,
  type SimpleClientOption,
  type SimpleServiceOption,
} from "@/features/packages-ui/components/packages-processing-studio";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Carnets de séances & temps de pose",
};

export default async function PackagesPage() {
  const { user, business } = await requireReadyBusiness();
  const client = await createServerSupabaseClient();

  const [clientsRes, servicesRes] = await Promise.all([
    client
      .from("clients")
      .select("id, first_name, last_name")
      .eq("business_id", business.id)
      .order("first_name", { ascending: true })
      .limit(200),
    client
      .from("services")
      .select("id, name, duration_minutes")
      .eq("business_id", business.id)
      .eq("active", true)
      .order("display_order", { ascending: true }),
  ]);

  const clients: SimpleClientOption[] = (clientsRes.data ?? []).map((c) => ({
    id: c.id,
    displayName: [c.first_name, c.last_name].filter(Boolean).join(" "),
  }));

  const services: SimpleServiceOption[] = (servicesRes.data ?? []).map((s) => ({
    id: s.id,
    name: s.name,
    durationMinutes: s.duration_minutes,
  }));

  return (
    <AppShell
      identity={areaIdentityOf({ user, business })}
      business={{ name: business.name, slug: business.slug }}
      current="services"
    >
      <PackagesProcessingStudio clients={clients} services={services} />
    </AppShell>
  );
}
