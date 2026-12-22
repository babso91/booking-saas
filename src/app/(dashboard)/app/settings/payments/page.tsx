import type { Metadata } from "next";

import { AppShell } from "@/features/agenda/components/app-shell";
import { requireReadyBusiness } from "@/features/auth/data/guards";
import { ClientPaymentsSettings } from "@/features/client-payments-ui/components/client-payments-settings";
import {
  paymentRuleSchema,
  type PaymentRule,
  type ServicePaymentOption,
} from "@/features/client-payments-ui/model";
import { areaIdentityOf } from "@/features/dashboard/area-identity";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Acomptes, arrhes & empreinte CB",
};

export default async function ClientPaymentsPage() {
  const { user, business } = await requireReadyBusiness();
  const client = await createServerSupabaseClient();

  const [servicesRes, settingsRes] = await Promise.all([
    client
      .from("services")
      .select("id, name, price_cents, duration_minutes")
      .eq("business_id", business.id)
      .eq("active", true)
      .order("display_order", { ascending: true }),
    client
      .from("business_settings")
      .select("currency")
      .eq("business_id", business.id)
      .maybeSingle(),
  ]);

  const servicesLoadError = Boolean(servicesRes.error);
  if (servicesRes.error) {
    console.error("Failed to load services for client payments page", {
      businessId: business.id,
      error: servicesRes.error,
    });
  }

  if (settingsRes.error) {
    console.error("Failed to load business currency for client payments page", {
      businessId: business.id,
      error: settingsRes.error,
    });
  }

  const rawCurrency = settingsRes.data?.currency?.trim().toUpperCase();
  const currency =
    rawCurrency && /^[A-Z]{3}$/.test(rawCurrency) ? rawCurrency : "EUR";

  const services: ServicePaymentOption[] = servicesLoadError
    ? []
    : (servicesRes.data ?? []).map((row) => ({
        id: row.id,
        name: row.name,
        priceCents: row.price_cents,
        durationMinutes: row.duration_minutes,
        currency,
      }));

  let initialRule: PaymentRule | null = null;
  let initialRuleLoadError = false;
  const firstServiceId = services[0]?.id;
  if (firstServiceId) {
    const { data: rawRule, error: ruleError } = await client.rpc(
      "client_payment_rule",
      {
        p_business_id: business.id,
        p_service_id: firstServiceId,
      },
    );
    if (ruleError) {
      initialRuleLoadError = true;
      console.error("Failed to load initial payment rule", {
        businessId: business.id,
        serviceId: firstServiceId,
        error: ruleError,
      });
    } else {
      const parsed = paymentRuleSchema.safeParse(rawRule);
      if (parsed.success) {
        initialRule = parsed.data;
      } else {
        initialRuleLoadError = true;
        console.error("Unreadable initial payment rule payload", {
          businessId: business.id,
          serviceId: firstServiceId,
        });
      }
    }
  }

  return (
    <AppShell
      identity={areaIdentityOf({ user, business })}
      business={{ name: business.name, slug: business.slug }}
      current="services"
    >
      <ClientPaymentsSettings
        services={services}
        servicesLoadError={servicesLoadError}
        initialRule={initialRule}
        initialRuleLoadError={initialRuleLoadError}
      />
    </AppShell>
  );
}
