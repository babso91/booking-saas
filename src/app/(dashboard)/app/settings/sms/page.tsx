import type { Metadata } from "next";

import { AppShell } from "@/features/agenda/components/app-shell";
import { requireReadyBusiness } from "@/features/auth/data/guards";
import { areaIdentityOf } from "@/features/dashboard/area-identity";
import { reminderMessage } from "@/features/sms/worker";
import { SmsUsagePanel } from "@/features/sms-ui/components/sms-usage-panel";
import type { SmsRemindersStatus } from "@/features/sms-ui/model";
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
          error: { code?: string; message?: string } | null;
        }>;
      };
    };
  };
};

/**
 * Reads `business_settings.sms_reminders_enabled` (added by #223 / 20261226).
 * Returns `"unknown"` whenever the setting cannot be read rather than falsely
 * reporting `"enabled"`.
 */
async function readSmsRemindersStatus(
  businessId: string,
): Promise<SmsRemindersStatus> {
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
      return "unknown";
    }
    if (typeof data?.sms_reminders_enabled !== "boolean") {
      return "unknown";
    }
    return data.sms_reminders_enabled ? "enabled" : "paused";
  } catch (error: unknown) {
    console.warn("Unable to read sms_reminders_enabled", error);
    return "unknown";
  }
}

export default async function SmsSettingsPage() {
  const { user, business } = await requireReadyBusiness();
  const smsRemindersStatus = await readSmsRemindersStatus(business.id);
  const previewText = reminderMessage({
    appointmentId: "preview",
    businessId: business.id,
    businessName: business.name,
    sender: "HIGANI",
    recipient: "+33600000000",
    localStartsAt: "15/12/2026 a 14:00",
  }).content;

  return (
    <AppShell
      identity={areaIdentityOf({ user, business })}
      business={{ name: business.name, slug: business.slug }}
      current="hours"
    >
      <SmsUsagePanel
        businessName={business.name}
        smsRemindersStatus={smsRemindersStatus}
        previewText={previewText}
      />
    </AppShell>
  );
}
