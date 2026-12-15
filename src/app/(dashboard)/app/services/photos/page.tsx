import type { Metadata } from "next";

import { AppShell } from "@/features/agenda/components/app-shell";
import { requireReadyBusiness } from "@/features/auth/data/guards";
import { areaIdentityOf } from "@/features/dashboard/area-identity";
import { ServicePhotoManager } from "@/features/service-photos/components/service-photo-manager";
import { listBusinessServicePhotos } from "@/features/service-photos/data/service-photos";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { AppSupabaseClient } from "@/lib/supabase/types";

export const metadata: Metadata = {
  title: "Photos par prestation",
};

export default async function ServicePhotosPage() {
  const { user, business } = await requireReadyBusiness();
  const client = await createServerSupabaseClient();
  const adminClient = createAdminSupabaseClient() as AppSupabaseClient;

  const [servicesRes, photos] = await Promise.all([
    client
      .from("services")
      .select("id, name, active")
      .eq("business_id", business.id)
      .eq("active", true)
      .order("display_order", { ascending: true }),
    listBusinessServicePhotos(client, adminClient, business.id),
  ]);

  const services = (servicesRes.data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    active: row.active,
  }));

  return (
    <AppShell
      identity={areaIdentityOf({ user, business })}
      business={{ name: business.name, slug: business.slug }}
      current="services"
    >
      <ServicePhotoManager services={services} initialPhotos={photos} />
    </AppShell>
  );
}
