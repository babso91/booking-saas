import type { Metadata } from "next";

import { AppShell } from "@/features/agenda/components/app-shell";
import { requireReadyBusiness } from "@/features/auth/data/guards";
import { areaIdentityOf } from "@/features/dashboard/area-identity";
import { SmsUsagePanel } from "@/features/sms-ui/components/sms-usage-panel";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Rappels SMS & quotas",
};

type UntypedBusinessSettingsClient = {
  from: (table: "business_settings") => {
    select: (columns: string) => {
      eq: (
        column: string,
        value: string,
      ) => {
        maybeSingle: () => Promise<{
          data: { sms_reminders_enabled?: boolean | null } | null;
          error: { code?: string } | null;
        }>;
      };
    };
  };
};

/**
 * Reads `business_settings.sms_reminders_enabled` (added by #223 / 20261226).
 * Falls back to `true` (the column default) before 20261226 is posed.
 */
async function readSmsRemindersEnabled(businessId: string): Promise<boolean> {
  try {
    const client =
      (await createServerSupabaseClient()) as unknown as UntypedBusinessSettingsClient;
    const { data, error } = await client
      .from("business_settings")
      .select("sms_reminders_enabled")
      .eq("business_id", businessId)
      .maybeSingle();
    if (error) {
      if (error.code !== "42703") {
        console.warn("Unable to read sms_reminders_enabled", error);
      }
      return true;
    }
    return data?.sms_reminders_enabled !== false;
  } catch {
    return true;
  }
}

export default async function SmsSettingsPage() {
  const { user, business } = await requireReadyBusiness();
  const smsRemindersEnabled = await readSmsRemindersEnabled(business.id);

  return (
    <AppShell
      identity={areaIdentityOf({ user, business })}
      business={{ name: business.name, slug: business.slug }}
      current="hours"
    >
      <SmsUsagePanel
        businessName={business.name}
        smsRemindersEnabled={smsRemindersEnabled}
      />
    </AppShell>
  );
}
