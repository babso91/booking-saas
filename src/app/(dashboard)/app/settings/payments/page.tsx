import type { Metadata } from "next";

import { AppShell } from "@/features/agenda/components/app-shell";
import { requireReadyBusiness } from "@/features/auth/data/guards";
import { ClientPaymentsSettings } from "@/features/client-payments-ui/components/client-payments-settings";
import type { ServicePaymentOption } from "@/features/client-payments-ui/model";
import { areaIdentityOf } from "@/features/dashboard/area-identity";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Acomptes, arrhes & empreinte CB",
};

export default async function ClientPaymentsPage() {
  const { user, business } = await requireReadyBusiness();
  const client = await createServerSupabaseClient();

  const { data } = await client
    .from("services")
    .select("id, name, price_cents, duration_minutes")
    .eq("business_id", business.id)
    .eq("active", true)
    .order("display_order", { ascending: true });

  const services: ServicePaymentOption[] = (data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    priceCents: row.price_cents,
    durationMinutes: row.duration_minutes,
    currency: "EUR",
  }));

  return (
    <AppShell
      identity={areaIdentityOf({ user, business })}
      business={{ name: business.name, slug: business.slug }}
      current="services"
    >
      <ClientPaymentsSettings services={services} />
    </AppShell>
  );
}
