import type { Metadata } from "next";

import { requireReadyBusiness } from "@/features/auth/data/guards";
import { areaIdentityOf } from "@/features/dashboard/area-identity";
import { AppShell } from "@/features/agenda/components/app-shell";
import { BookingHorizonEditor } from "@/features/availability/components/booking-horizon-editor";
import { BookingNoticeEditor } from "@/features/availability/components/booking-notice-editor";
import { BookingRhythmEditor } from "@/features/availability/components/booking-rhythm-editor";
import { BusinessHoursEditor } from "@/features/availability/components/business-hours-editor";
import { ClosuresEditor } from "@/features/availability/components/closures-editor";
import { DateHoursEditor } from "@/features/availability/components/date-hours-editor";
import { BookingPolicyEditor } from "@/features/booking-policy/components/booking-policy-editor";
import { ClientPhoneEditor } from "@/features/booking-policy/components/client-phone-editor";
import { ReminderSettingsEditor } from "@/features/notifications/components/reminder-settings-editor";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { databaseException } from "@/lib/supabase/errors";

export const metadata: Metadata = {
  title: "Horaires",
};

export default async function BusinessHoursPage() {
  // Also checked here: the layout guard does not stop the page from being
  // rendered into the payload of its redirect response.
  const { user, business } = await requireReadyBusiness();
  const canEditSettings =
    business.role === "owner" || business.role === "admin";
  const settings = canEditSettings
    ? await (
        await createServerSupabaseClient()
      )
        .from("business_settings")
        .select(
          "cancellation_lead_minutes, reschedule_lead_minutes, minimum_booking_notice_minutes, maximum_booking_advance_days, slot_interval_minutes, buffer_minutes, email_reminders_enabled, sms_reminders_enabled, require_client_phone",
        )
        .eq("business_id", business.id)
        .single()
    : null;
  if (settings?.error) throw databaseException(settings.error);

  return (
    <AppShell
      identity={areaIdentityOf({ user, business })}
      business={{ name: business.name, slug: business.slug }}
      current="hours"
    >
      {/* The business's zone (from the session), never the browser's. */}
      <BusinessHoursEditor
        timezone={business.timezone}
        scope={{ userId: user.id, businessId: business.id }}
        scheduleOptions={
          settings?.data ? (
            <>
              <BookingPolicyEditor
                businessId={business.id}
                initial={{
                  cancellationLeadMinutes:
                    settings.data.cancellation_lead_minutes,
                  rescheduleLeadMinutes: settings.data.reschedule_lead_minutes,
                }}
              />
              <ClientPhoneEditor initial={settings.data.require_client_phone} />
              <ReminderSettingsEditor
                businessId={business.id}
                initial={{
                  email: settings.data.email_reminders_enabled,
                  sms: settings.data.sms_reminders_enabled,
                }}
              />
              <DateHoursEditor businessId={business.id} />
              <ClosuresEditor businessId={business.id} />
              <BookingRhythmEditor
                businessId={business.id}
                initial={{
                  slotIntervalMinutes: settings.data.slot_interval_minutes,
                  bufferMinutes: settings.data.buffer_minutes,
                }}
              />
              <BookingNoticeEditor
                businessId={business.id}
                initialMinutes={settings.data.minimum_booking_notice_minutes}
              />
              <BookingHorizonEditor
                businessId={business.id}
                initialDays={settings.data.maximum_booking_advance_days}
              />
            </>
          ) : null
        }
      />
    </AppShell>
  );
}
