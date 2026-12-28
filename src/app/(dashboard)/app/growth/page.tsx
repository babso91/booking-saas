import type { Metadata } from "next";

import { AppShell } from "@/features/agenda/components/app-shell";
import { requireReadyBusiness } from "@/features/auth/data/guards";
import { areaIdentityOf } from "@/features/dashboard/area-identity";
import { GrowthStudio } from "@/features/growth-tools/components/growth-studio";
import {
  getBusinessReviewSettings,
  listBusinessGiftCards,
} from "@/features/growth-tools/data/growth";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Cartes cadeaux & avis Google",
};

export default async function GrowthToolsPage() {
  const { user, business } = await requireReadyBusiness();
  const client = await createServerSupabaseClient();

  const [initialCards, initialReviewSettings] = await Promise.all([
    listBusinessGiftCards(client, business.id),
    getBusinessReviewSettings(client, business.id),
  ]);

  return (
    <AppShell
      identity={areaIdentityOf({ user, business })}
      business={{ name: business.name, slug: business.slug }}
      current="loyalty"
    >
      <GrowthStudio
        businessName={business.name}
        initialCards={initialCards}
        initialReviewSettings={initialReviewSettings}
      />
    </AppShell>
  );
}
