import "server-only";

import type { EmailLookToSend } from "@/features/notifications/look/data";
import { renderCustomerEmail } from "@/features/notifications/templates/customer";
import type { ConfiguredTransport } from "@/features/notifications/transport";
import type { MatchedOffer } from "@/features/waitlist-server/data";
import { getPublicEnv } from "@/lib/env/public";

// The two emails of the waiting list. The token travels in the URL FRAGMENT
// (after #): browsers never send it to a server nor put it in a referrer.

const TIMEOUT_MS = 10_000;

export async function sendConfirmationEmail(
  configured: ConfiguredTransport,
  input: {
    requestId: string;
    to: string;
    firstName: string;
    businessName: string;
    token: string;
  },
) {
  const link = `${getPublicEnv().NEXT_PUBLIC_APP_URL}/liste-attente/confirmer#t=${input.token}`;
  const subject = `Confirmez votre liste d’attente chez ${input.businessName}`;
  await configured.transport.send(
    {
      to: input.to,
      from: configured.from,
      subject,
      text: [
        `Bonjour ${input.firstName},`,
        "",
        `Pour recevoir un e-mail quand un créneau se libère chez ${input.businessName}, confirmez ici :`,
        link,
        "",
        "Rien n’est réservé pour vous : le premier qui réserve un créneau libéré l’obtient.",
        "Si vous n’avez rien demandé, ignorez cet email : vous ne recevrez rien d’autre.",
      ].join("\n"),
      html: renderCustomerEmail({
        subject,
        preheader: "Un geste, et vous êtes sur la liste.",
        business: input.businessName,
        title: "Plus qu’un geste.",
        intro: [
          `Bonjour ${input.firstName},`,
          `Pour recevoir un e-mail quand un créneau se libère chez ${input.businessName}, confirmez votre adresse.`,
        ],
        details: [],
        button: { label: "Confirmer mon adresse", url: link },
        notes: [
          "Rien n’est réservé pour vous : le premier qui réserve un créneau libéré l’obtient.",
          "Si vous n’avez rien demandé, ignorez cet e-mail : vous ne recevrez rien d’autre.",
        ],
        footer: {},
      }),
      idempotencyKey: `waitlist-confirm-${input.requestId}`,
    },
    AbortSignal.timeout(TIMEOUT_MS),
  );
}

export async function sendOfferEmail(
  configured: ConfiguredTransport,
  offer: MatchedOffer,
  look: EmailLookToSend | null = null,
) {
  const link = `${getPublicEnv().NEXT_PUBLIC_APP_URL}/liste-attente/offre/${offer.offerId}#t=${offer.token}`;
  const when = new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "full",
    timeStyle: "short",
    timeZone: offer.timezone,
  }).format(new Date(offer.startsAt));
  const until = new Intl.DateTimeFormat("fr-FR", {
    timeStyle: "short",
    timeZone: offer.timezone,
  }).format(new Date(offer.expiresAt));
  // The establishment's wall clock: "YYYY-MM-DDTHH:MM".
  const at = new Intl.DateTimeFormat("sv-SE", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: offer.timezone,
  })
    .format(new Date(offer.startsAt))
    .replace(" ", "T");
  const subject = `Un créneau s’est libéré chez ${offer.businessName}`;
  await configured.transport.send(
    {
      to: offer.email,
      from: configured.from,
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
          moment: { at, service: offer.serviceName },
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
      idempotencyKey: `waitlist-offer-${offer.offerId}`,
    },
    AbortSignal.timeout(TIMEOUT_MS),
  );
}
