import type { MatchedOffer } from "@/features/waitlist-server/data";

import { renderCustomerEmail, type CustomerLook } from "./customer";

/** A place that came free, for the first person who takes it. */
export function renderOffer(
  offer: Omit<MatchedOffer, "offerId" | "token" | "email">,
  link: string,
  look: CustomerLook | null = null,
) {
  const at = (instant: string, style: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("fr-FR", {
      ...style,
      timeZone: offer.timezone,
    }).format(new Date(instant));
  const when = at(offer.startsAt, { dateStyle: "full", timeStyle: "short" });
  const until = at(offer.expiresAt, { timeStyle: "short" });
  // The establishment's wall clock: "YYYY-MM-DDTHH:MM".
  const clock = new Intl.DateTimeFormat("sv-SE", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: offer.timezone,
  })
    .format(new Date(offer.startsAt))
    .replace(" ", "T");
  const subject = `Un créneau s’est libéré chez ${offer.businessName}`;
  return {
    subject,
    text: [
      `Bonjour ${offer.firstName},`,
      "",
      `${offer.serviceName} : un créneau s’est libéré le ${when}.`,
      `Il revient à la première personne qui le réserve. Offre valable jusqu’à ${until} :`,
      link,
    ].join("\n"),
    html: renderCustomerEmail(
      {
        subject,
        preheader: `${when} · ${offer.serviceName}`,
        business: offer.businessName,
        title: "Une place pour vous.",
        intro: [
          `Bonjour ${offer.firstName},`,
          `Un créneau s’est libéré. Il revient à la première personne qui le réserve, jusqu’à ${until.replace(":", " h ")}.`,
        ],
        moment: { at: clock, service: offer.serviceName },
        details: [{ label: "Prestation", lines: [offer.serviceName] }],
        phrase: "slotFreed",
        button: { label: "Réserver ce créneau", url: link },
        notes: [
          "Vous recevez cet e-mail parce que vous êtes sur la liste d’attente.",
        ],
        footer: {
          note: `Heures indiquées à l’heure de l’établissement (${offer.timezone}).`,
        },
      },
      look,
    ),
  };
}
