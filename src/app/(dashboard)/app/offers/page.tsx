import type { Metadata } from "next";

import { Notice } from "@/components/ui/notice";
import { AppShell } from "@/features/agenda/components/app-shell";
import { requireReadyBusiness } from "@/features/auth/data/guards";
import { areaIdentityOf } from "@/features/dashboard/area-identity";
import { OffersRoom } from "@/features/money/components/offers-room";
import { readOffers } from "@/features/offers-server/data";
import { AppException } from "@/lib/errors";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Offres et codes",
};

export default async function OffersPage() {
  const { user, business } = await requireReadyBusiness();
  const client = await createServerSupabaseClient();
  const book = await readOffers(client, business.id).catch((error: unknown) => {
    // A teammate does not set prices: said, not an error.
    if (error instanceof AppException && error.code === "forbidden")
      return null;
    throw error;
  });

  return (
    <AppShell
      identity={areaIdentityOf({ user, business })}
      business={{ name: business.name, slug: business.slug }}
      current="offers"
    >
      {book ? (
        <OffersRoom initial={book} slug={business.slug} />
      ) : (
        <div className="mx-auto w-full max-w-xl px-4 py-10">
          <Notice title="Réservé à la direction">
            Les offres de {business.name} se règlent depuis le compte
            propriétaire ou administrateur.
          </Notice>
        </div>
      )}
    </AppShell>
  );
}
