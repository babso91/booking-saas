import type { Metadata } from "next";
import { z } from "zod";

import { Notice } from "@/components/ui/notice";
import { AppShell } from "@/features/agenda/components/app-shell";
import { requireReadyBusiness } from "@/features/auth/data/guards";
import { getBusinessContext } from "@/features/businesses/data/business-context";
import { readOnlineMoney } from "@/features/client-payments/data";
import { areaIdentityOf } from "@/features/dashboard/area-identity";
import { MoneyRoom } from "@/features/money/components/money-room";
import { readMoneyBook } from "@/features/money/data";
import { AppException } from "@/lib/errors";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Ton argent",
};

export default async function MoneyPage({
  searchParams,
}: PageProps<"/app/money">) {
  // Also checked here: the layout guard does not stop the page from being
  // rendered into the payload of its redirect response.
  const { user, business } = await requireReadyBusiness();
  const visit = z.uuid().safeParse((await searchParams).visit);
  const client = await createServerSupabaseClient();
  const [book, refunds, { timezone }] = await Promise.all([
    readMoneyBook(client, business.id).catch((error: unknown) => {
      // A teammate has no access to the owner's money: said, not an error.
      if (error instanceof AppException && error.code === "forbidden")
        return null;
      throw error;
    }),
    // Unread, the room says so: her book is still hers to open.
    readOnlineMoney(client, business.id).catch(() => null),
    getBusinessContext(client),
  ]);

  return (
    <AppShell
      identity={areaIdentityOf({ user, business })}
      business={{ name: business.name, slug: business.slug }}
      current="money"
    >
      {book ? (
        <MoneyRoom
          key={visit.data}
          initial={book}
          refunds={refunds}
          timezone={timezone}
          visitId={visit.success ? visit.data : undefined}
        />
      ) : (
        <div className="mx-auto w-full max-w-xl px-4 py-10">
          <Notice title="Réservé au compte propriétaire">
            Seul le compte propriétaire de {business.name} voit l’argent reçu.
          </Notice>
        </div>
      )}
    </AppShell>
  );
}
