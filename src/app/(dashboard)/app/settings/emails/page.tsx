import type { Metadata } from "next";

import { Notice } from "@/components/ui/notice";
import { AppShell } from "@/features/agenda/components/app-shell";
import { requireReadyBusiness } from "@/features/auth/data/guards";
import { areaIdentityOf } from "@/features/dashboard/area-identity";
import { EmailsRoom } from "@/features/notifications/look/studio/emails-room";

// The faces a card can be printed in.
import "@/features/experience/fonts";

export const metadata: Metadata = {
  title: "Mes e-mails",
};

export default async function EmailsPage() {
  const { user, business } = await requireReadyBusiness();
  const { id, name, slug, role, timezone } = business;

  return (
    <AppShell
      identity={areaIdentityOf({ user, business })}
      business={{ name, slug }}
      current="emails"
    >
      {role === "owner" ? (
        <EmailsRoom
          key={`${user.id}:${id}`}
          business={{ id, name, slug }}
          today={new Intl.DateTimeFormat("sv-SE", {
            timeZone: timezone,
          }).format(new Date())}
        />
      ) : (
        <div className="mx-auto w-full max-w-xl px-4 py-10">
          <Notice title="Réservé au compte propriétaire">
            Seul le compte propriétaire de {name} règle les e-mails.
          </Notice>
        </div>
      )}
    </AppShell>
  );
}
