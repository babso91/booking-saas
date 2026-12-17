import type { Metadata } from "next";

import { AppShell } from "@/features/agenda/components/app-shell";
import { requireReadyBusiness } from "@/features/auth/data/guards";
import { areaIdentityOf } from "@/features/dashboard/area-identity";
import { GrowthStudio } from "@/features/growth-tools/components/growth-studio";
import {
  DEFAULT_REVIEW_SETTINGS,
  getBusinessReviewSettings,
  listBusinessGiftCards,
} from "@/features/growth-tools/data/growth";
import type {
  GiftCardDto,
  ReviewSettingsDto,
} from "@/features/growth-tools/schemas/growth";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Cartes cadeaux & avis Google",
};

export default async function GrowthToolsPage() {
  const { user, business } = await requireReadyBusiness();
  const client = await createServerSupabaseClient();

  let initialCards: GiftCardDto[] = [];
  let initialReviewSettings: ReviewSettingsDto = DEFAULT_REVIEW_SETTINGS;

  try {
    [initialCards, initialReviewSettings] = await Promise.all([
      listBusinessGiftCards(client, business.id),
      getBusinessReviewSettings(client, business.id),
    ]);
  } catch {
    initialCards = [];
    initialReviewSettings = DEFAULT_REVIEW_SETTINGS;
  }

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
