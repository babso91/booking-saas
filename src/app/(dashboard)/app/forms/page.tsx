import type { Metadata } from "next";

import { Notice } from "@/components/ui/notice";
import { AppShell } from "@/features/agenda/components/app-shell";
import { requireReadyBusiness } from "@/features/auth/data/guards";
import { FormsRoom } from "@/features/client-forms/components/forms-room";
import { listTemplates } from "@/features/client-forms/data/forms";
import { areaIdentityOf } from "@/features/dashboard/area-identity";
import { AppException } from "@/lib/errors";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Questionnaires",
};

export default async function FormsPage() {
  const { user, business } = await requireReadyBusiness();
  const client = await createServerSupabaseClient();
  const templates = await listTemplates(client, business.id).catch(
    (error: unknown) => {
      // A teammate does not write them: said, not an error.
      if (error instanceof AppException && error.code === "permission_denied")
        return null;
      throw error;
    },
  );

  return (
    <AppShell
      identity={areaIdentityOf({ user, business })}
      business={{ name: business.name, slug: business.slug }}
      current="forms"
    >
      {templates ? (
        <FormsRoom key={`${user.id}:${business.id}`} initial={templates} />
      ) : (
        <div className="mx-auto w-full max-w-xl px-4 py-10">
          <Notice title="Réservé à la direction">
            Les questionnaires de {business.name} se règlent depuis le compte
            propriétaire ou administrateur.
          </Notice>
        </div>
      )}
    </AppShell>
  );
}
