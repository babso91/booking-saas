import { addDaysToLocalDate } from "@/lib/time/local-date";

import type { EmailLookToSend } from "../data";
import type { Phrase } from "../../templates/customer";
import { renderOffer } from "../../templates/offer";
import { renderEmail, renderRefund } from "../../templates/render";

// The real emails over an invented visit: what she sees is what leaves.

export const mailNames: Record<Phrase, string> = {
  confirmation: "Confirmation",
  reminder: "Rappel",
  changed: "Modification",
  cancelled: "Annulation",
  slotFreed: "Place libérée",
  refunded: "Remboursement",
};
const types = {
  confirmation: "booking_confirmation",
  reminder: "appointment_reminder",
  changed: "appointment_changed",
  cancelled: "appointment_cancelled",
} as const;

const NONE = "00000000-0000-4000-8000-000000000000";

export function sampleEmail(
  kind: Phrase,
  business: { name: string; slug: string },
  look: EmailLookToSend | null,
  today: string,
) {
  const date = addDaysToLocalDate(today, 5);
  const at = (time: string) => ({
    instant: `${date}T${time}:00Z`,
    local: `${date}T${time}`,
  });
  const [start, end] = [at("14:30"), at("15:30")];
  const service = "Votre prestation";
  if (kind === "slotFreed")
    return renderOffer(
      {
        firstName: "Camille",
        businessName: business.name,
        serviceName: service,
        startsAt: start.instant,
        timezone: "UTC",
        expiresAt: end.instant,
      },
      "#",
      look,
    );
  const claim = {
    id: NONE,
    claimId: NONE,
    businessId: NONE,
    attempt: 1,
    recipient: "camille@example.com",
    message: null,
    business: {
      ...business,
      contactEmail: null,
      phone: null,
      location: null,
      timezone: "Europe/Paris",
    },
  };
  if (kind === "refunded")
    return renderRefund(
      {
        ...claim,
        type: "payment_refunded",
        refund: {
          cents: 2000,
          paidCents: 2000,
          service,
          firstName: "Camille",
          localStartsAt: start.local,
        },
        appointment: { id: NONE, version: 1 },
      },
      { look },
    );
  return renderEmail(
    {
      ...claim,
      type: types[kind],
      appointment: {
        id: NONE,
        version: 1,
        status: kind === "cancelled" ? "cancelled" : "confirmed",
        startsAt: start.instant,
        endsAt: end.instant,
        localStartsAt: start.local,
        localEndsAt: end.local,
        serviceName: service,
        durationMinutes: 60,
        priceCents: 4500,
        currency: "EUR",
        clientFirstName: "Camille",
      },
    },
    { appUrl: "https://app.higani.com", look },
  );
}
