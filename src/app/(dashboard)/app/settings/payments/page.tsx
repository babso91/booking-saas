import type { Metadata } from "next";

import { Notice } from "@/components/ui/notice";
import { AppShell } from "@/features/agenda/components/app-shell";
import { requireReadyBusiness } from "@/features/auth/data/guards";
import { getBusinessContext } from "@/features/businesses/data/business-context";
import { readPaymentSettings } from "@/features/client-payments/data";
import { areaIdentityOf } from "@/features/dashboard/area-identity";
import { PaymentsRoom } from "@/features/money/components/payments-room";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Paiement en ligne",
};

export default async function PaymentsPage({
  searchParams,
}: PageProps<"/app/settings/payments">) {
  const { user, business } = await requireReadyBusiness();
  const client = await createServerSupabaseClient();
  const { role } = await getBusinessContext(client);
  const { connect } = await searchParams;

  return (
    <AppShell
      identity={areaIdentityOf({ user, business })}
      business={{ name: business.name, slug: business.slug }}
      current="payments"
    >
      {role === "owner" ? (
        <PaymentsRoom
          initial={await readPaymentSettings(client, business.id)}
          businessName={business.name}
          back={
            connect === "return" || connect === "refresh" ? connect : undefined
          }
        />
      ) : (
        <div className="mx-auto w-full max-w-xl px-4 py-10">
          <Notice title="Réservé au compte propriétaire">
            Seul le compte propriétaire de {business.name} règle le paiement en
            ligne.
          </Notice>
        </div>
      )}
    </AppShell>
  );
}
