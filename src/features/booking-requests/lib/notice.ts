import {
  renderCustomerEmail,
  type CustomerLook,
} from "@/features/notifications/templates/customer";
import { renderHiganiEmail } from "@/features/notifications/templates/higani";
import {
  formatDuration,
  singleLine,
} from "@/features/notifications/templates/render-text";

export type RequestNotice = {
  kind: "to_answer" | "received" | "declined" | "expired";
  business_name: string;
  slug: string;
  timezone: string;
  service_name: string;
  starts_at: string;
  expires_at: string;
  duration_minutes: number;
  price_cents: number;
  currency: string;
  /** On top of the price, for a home visit. */
  travel_fee_cents: number | null;
  first_name: string;
  last_name: string | null;
  decline_reason: string | null;
};

/** The e-mails of a request; once accepted, the usual confirmation goes. */
export function renderRequestNotice(
  notice: RequestNotice,
  appUrl: string,
  look: CustomerLook | null = null,
) {
  const at = (instant: string) =>
    new Intl.DateTimeFormat("fr-FR", {
      dateStyle: "full",
      timeStyle: "short",
      timeZone: notice.timezone,
    }).format(new Date(instant));
  const when = at(notice.starts_at);
  const until = at(notice.expires_at);
  const business = singleLine(notice.business_name);
  const service = singleLine(notice.service_name);
  const firstName = singleLine(notice.first_name);

  if (notice.kind === "to_answer") {
    const who = singleLine(`${notice.first_name} ${notice.last_name ?? ""}`);
    const url = `${appUrl}/app/requests`;
    const mail = {
      subject: `${who} attend ta réponse`,
      preheader: `${service}, ${when}`,
      title: "Une demande à valider.",
      italic: "Tu dis oui ?",
      lines: [
        `${who} aimerait venir pour « ${service} », ${when}.`,
        `Le créneau est gardé jusqu’au ${until}.`,
      ],
      button: { label: "Voir la demande", url },
      note: "Sans réponse de ta part, le créneau se libère tout seul et la personne est prévenue.",
    };
    return {
      subject: mail.subject,
      text: [
        ...mail.lines,
        mail.note,
        `${mail.button.label} : ${url}`,
        "L’équipe Higani",
      ].join("\n\n"),
      html: renderHiganiEmail(mail, appUrl),
    };
  }

  const url = `${appUrl}/b/${notice.slug}`;
  const reason = notice.decline_reason?.trim();
  const words = {
    received: {
      subject: `Votre demande chez ${business} est bien arrivée`,
      title: "C’est demandé.",
      intro: [
        `Votre demande est bien arrivée chez ${business}. Ce n’est pas encore un rendez-vous : il vous faut une réponse.`,
        `Le créneau est gardé pour vous jusqu’au ${until}. Vous recevrez un e-mail dans tous les cas.`,
      ],
    },
    declined: {
      subject: `Votre demande chez ${business} n’a pas été acceptée`,
      title: "Pas cette fois.",
      intro: [
        `${business} ne peut pas accepter votre demande. Le créneau n’est plus réservé pour vous.`,
      ],
    },
    expired: {
      subject: `Votre demande chez ${business} est restée sans réponse`,
      title: "Pas de réponse à temps.",
      intro: [
        `${business} n’a pas pu répondre à temps. Le créneau n’est plus réservé pour vous, et vous n’avez pas de rendez-vous.`,
      ],
    },
  }[notice.kind];
  const waiting = notice.kind === "received";
  const intro = [`Bonjour ${firstName},`, ...words.intro];
  const money = (cents: number) =>
    new Intl.NumberFormat("fr-FR", {
      style: "currency",
      currency: notice.currency,
    }).format(cents / 100);
  const price = notice.travel_fee_cents
    ? `${money(notice.price_cents)} + ${money(notice.travel_fee_cents)} de déplacement`
    : money(notice.price_cents);
  // The establishment's wall clock: "YYYY-MM-DDTHH:MM".
  const clock = new Intl.DateTimeFormat("sv-SE", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: notice.timezone,
  })
    .format(new Date(notice.starts_at))
    .replace(" ", "T");
  return {
    subject: words.subject,
    text: [
      ...intro,
      `${service}, ${when}`,
      ...(waiting
        ? [
            `Durée : ${formatDuration(notice.duration_minutes)}. Prix : ${price}.`,
          ]
        : [...(reason ? [reason] : []), `Choisir un autre moment : ${url}`]),
    ].join("\n\n"),
    html: renderCustomerEmail(
      {
        subject: words.subject,
        preheader: `${service} · ${when}`,
        business,
        title: words.title,
        intro,
        message:
          notice.kind === "declined" && reason ? reason.split("\n") : undefined,
        moment: { at: clock, service },
        cancelled: !waiting,
        details: waiting
          ? [
              {
                label: "Votre demande",
                lines: [
                  service,
                  `${formatDuration(notice.duration_minutes)} · ${price}`,
                ],
              },
            ]
          : [],
        button: waiting ? undefined : { label: "Choisir un autre moment", url },
        notes: [],
        footer: {
          note: `Heures indiquées à l’heure de l’établissement (${notice.timezone}).`,
          url,
        },
      },
      look,
    ),
  };
}
