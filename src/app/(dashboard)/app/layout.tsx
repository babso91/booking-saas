import { DashboardMediaProvider } from "@/features/appearance/components/dashboard-media-provider";
import { emptyDashboardMedia } from "@/features/appearance/dashboard-media";
import { readDashboardMedia } from "@/features/appearance/server/dashboard-media";
import { FinishProvider } from "@/features/appearance/components/finish-provider";
import { NavigationSession } from "@/features/dashboard/room-navigation";
import { BookingNotifications } from "@/features/dashboard/components/booking-notifications";
import {
  areaIdentityKey,
  areaIdentityOf,
} from "@/features/dashboard/area-identity";
import { requireReadyBusiness } from "@/features/auth/data/guards";
import { AccountAppearanceProvider } from "@/features/appearance/components/appearance-provider";
import { loadArea } from "@/features/appearance/server/area-appearance";
import { ClientTermProvider } from "@/features/experience/studio/wording";
import { readClientTerm } from "@/features/wording/data";
import { CLIENT } from "@/features/wording/model";
import { createServerSupabaseClient } from "@/lib/supabase/server";

// Server-side gate of the professional area: unauthenticated → /login,
// signed in without business → /onboarding. Data access is still authorised
// by the DAL and RLS on every request; this only routes the visitor.
//
// Her appearance is read from her account, for this business, so the area is
// rendered in it at once, on every device.
export default async function PrivateAppLayout({
  children,
}: LayoutProps<"/app">) {
  const session = await requireReadyBusiness();
  const owner = areaIdentityKey(areaIdentityOf(session));
  const [area, term, images] = await Promise.all([
    loadArea(),
    createServerSupabaseClient()
      .then((client) => readClientTerm(client, session.business.id))
      .catch(() => CLIENT),
    readDashboardMedia(session.business).catch(() => emptyDashboardMedia),
  ]);

  return (
    <DashboardMediaProvider
      key={owner}
      membershipId={session.business.membershipId}
      canEditLogo={session.business.role !== "practitioner"}
      initial={images}
    >
      <FinishProvider
        key={owner}
        membershipId={session.business.membershipId}
        initial={session.business.finish}
      >
        <AccountAppearanceProvider area={area}>
          <BookingNotifications membershipId={session.business.membershipId}>
            <NavigationSession key={owner} owner={owner}>
              <ClientTermProvider term={term}>{children}</ClientTermProvider>
            </NavigationSession>
          </BookingNotifications>
        </AccountAppearanceProvider>
      </FinishProvider>
    </DashboardMediaProvider>
  );
}
