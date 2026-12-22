import type { Metadata } from "next";

import { AppShell } from "@/features/agenda/components/app-shell";
import { requireReadyBusiness } from "@/features/auth/data/guards";
import { serviceProcessing } from "@/features/availability/processing";
import { areaIdentityOf } from "@/features/dashboard/area-identity";
import { listPackages } from "@/features/packages";
import {
  PackagesProcessingStudio,
  type ServiceProcessingState,
  type SimpleClientOption,
  type SimpleServiceOption,
} from "@/features/packages-ui/components/packages-processing-studio";
import type { PackageSummaryDto } from "@/features/packages-ui/model";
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
      .select("id, first_name, last_name", { count: "exact" })
      .eq("business_id", business.id)
      .is("erased_at", null)
      .order("first_name", { ascending: true })
      .limit(200),
    client
      .from("services")
      .select("id, name, duration_minutes")
      .eq("business_id", business.id)
      .eq("active", true)
      .order("display_order", { ascending: true }),
  ]);

  const clientsLoadError = Boolean(clientsRes.error);
  if (clientsRes.error) {
    console.error("Failed to load clients for packages page", {
      businessId: business.id,
      error: clientsRes.error,
    });
  }

  const servicesLoadError = Boolean(servicesRes.error);
  if (servicesRes.error) {
    console.error("Failed to load services for packages page", {
      businessId: business.id,
      error: servicesRes.error,
    });
  }

  const clients: SimpleClientOption[] = clientsLoadError
    ? []
    : (clientsRes.data ?? []).map((c) => ({
        id: c.id,
        displayName: [c.first_name, c.last_name].filter(Boolean).join(" "),
      }));

  const totalClientsCount = clientsLoadError
    ? 0
    : (clientsRes.count ?? clients.length);

  const services: SimpleServiceOption[] = servicesLoadError
    ? []
    : (servicesRes.data ?? []).map((s) => ({
        id: s.id,
        name: s.name,
        durationMinutes: s.duration_minutes,
      }));

  const firstClientId = clients[0]?.id ?? null;
  const firstServiceId = services[0]?.id ?? null;

  const [initialPackagesResult, initialProcessingResult] =
    await Promise.allSettled([
      firstClientId
        ? listPackages(client, business.id, firstClientId)
        : Promise.resolve<PackageSummaryDto[]>([]),
      firstServiceId
        ? serviceProcessing(client, business.id, firstServiceId)
        : Promise.resolve<ServiceProcessingState | null>(null),
    ]);

  let initialPackages: PackageSummaryDto[] = [];
  let packagesLoadError = false;
  if (initialPackagesResult.status === "fulfilled") {
    initialPackages = initialPackagesResult.value;
  } else {
    packagesLoadError = true;
    console.error("Failed to load initial packages for client", {
      businessId: business.id,
      clientId: firstClientId,
      error: initialPackagesResult.reason,
    });
  }

  let initialProcessing: ServiceProcessingState | null = null;
  let processingLoadError = false;
  if (initialProcessingResult.status === "fulfilled") {
    initialProcessing = initialProcessingResult.value;
  } else {
    processingLoadError = true;
    console.error("Failed to load initial service processing config", {
      businessId: business.id,
      serviceId: firstServiceId,
      error: initialProcessingResult.reason,
    });
  }

  return (
    <AppShell
      identity={areaIdentityOf({ user, business })}
      business={{ name: business.name, slug: business.slug }}
      current="services"
    >
      <PackagesProcessingStudio
        clients={clients}
        totalClientsCount={totalClientsCount}
        services={services}
        initialPackages={initialPackages}
        initialProcessing={initialProcessing}
        clientsLoadError={clientsLoadError}
        servicesLoadError={servicesLoadError}
        packagesLoadError={packagesLoadError}
        processingLoadError={processingLoadError}
      />
    </AppShell>
  );
}
