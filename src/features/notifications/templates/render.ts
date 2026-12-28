import { formatPrice } from "@/features/agenda/client/money";
import { hubAppointmentPath, hubSignInHref } from "@/features/client-hub/links";

import type { EmailLookToSend } from "../look/data";
import type {
  ClaimedEmail,
  EmailType,
  RefundEmail,
} from "../schemas/claimed-email";
import {
  renderCustomerEmail,
  type CustomerEmail,
  type Phrase,
} from "./customer";
import type { EmailPractical } from "./practical";
import {
  formatDuration,
  formatLocalDate,
  formatLocalTime,
  singleLine,
} from "./render-text";

export {
  escapeHtml,
  formatDuration,
  formatLocalDate,
  formatLocalTime,
  singleLine,
} from "./render-text";

// Customer emails, in French, addressed with "vous" like the booking page.
// Every value comes from the claimed email (the business's own data and
// this appointment's snapshots): no CRM field (notes, other appointments,
// loyalty) is ever read. An unexpected closure adds its reason and the
// professional's own words to her customers. Plain text is the reference; the HTML version
// escapes every interpolated value. The management link resumes this exact
// appointment after email-code verification. It never grants access by itself.

export type RenderedEmail = { subject: string; text: string; html: string };

/** The title and the phrase of each, in the professional's look. */
const LOOKS: Record<EmailType, { title: string; phrase: Phrase }> = {
  booking_confirmation: { title: "C’est confirmé.", phrase: "confirmation" },
  appointment_reminder: { title: "C’est bientôt.", phrase: "reminder" },
  appointment_changed: { title: "Du changement.", phrase: "changed" },
  appointment_cancelled: { title: "C’est annulé.", phrase: "cancelled" },
};

const HEADLINES: Record<EmailType, { subject: string; lead: string }> = {
  booking_confirmation: {
    subject: "Rendez-vous confirmé",
    lead: "Votre rendez-vous est confirmé.",
  },
  appointment_reminder: {
    subject: "Rappel de votre rendez-vous",
    lead: "Petit rappel de votre prochain rendez-vous.",
  },
  appointment_changed: {
    subject: "Rendez-vous modifié",
    lead: "Votre rendez-vous a été modifié. Voici ses nouvelles informations.",
  },
  appointment_cancelled: {
    subject: "Rendez-vous annulé",
    lead: "Votre rendez-vous a été annulé.",
  },
};

// An unexpected closure (closure_commit): the same email, saying why.
const CLOSURE_HEADLINES: Partial<
  Record<EmailType, (business: string) => { subject: string; lead: string }>
> = {
  appointment_changed: (business) => ({
    subject: "Fermeture exceptionnelle : rendez-vous déplacé",
    lead: `${business} est exceptionnellement fermé à la date prévue : votre rendez-vous a été déplacé. Voici ses nouvelles informations.`,
  }),
  appointment_cancelled: (business) => ({
    subject: "Fermeture exceptionnelle : rendez-vous annulé",
    lead: `${business} est exceptionnellement fermé à la date prévue : votre rendez-vous a été annulé.`,
  }),
};

/** The professional's words, line by line, without control characters. */
function messageLines(message: string) {
  return message
    .split(/\r\n|\r|\n/)
    .map(singleLine)
    .filter(Boolean)
    .slice(0, 12);
}

export function renderEmail(
  email: ClaimedEmail,
  options: {
    appUrl: string;
    /** Her published "Infos pratiques" (point 153), never in a cancellation. */
    practical?: EmailPractical | null;
    /** The look they chose; null: the default model. */
    look?: EmailLookToSend | null;
  },
): RenderedEmail {
  const business = singleLine(email.business.name);
  const service = singleLine(email.appointment.serviceName);
  const firstName = email.appointment.clientFirstName
    ? singleLine(email.appointment.clientFirstName)
    : null;
  const closure =
    email.notice?.kind === "closure"
      ? CLOSURE_HEADLINES[email.type]?.(business)
      : undefined;
  const headline = closure ?? HEADLINES[email.type];
  const words =
    closure && email.notice?.message ? messageLines(email.notice.message) : [];
  const when = `${formatLocalDate(email.appointment.localStartsAt)} à ${formatLocalTime(email.appointment.localStartsAt)}`;
  const publicUrl = new URL(
    `/b/${encodeURIComponent(email.business.slug)}`,
    options.appUrl,
  ).toString();
  const cancelled = email.type === "appointment_cancelled";
  const managementUrl = new URL(
    hubSignInHref(hubAppointmentPath(email.businessId, email.appointment.id)),
    options.appUrl,
  ).toString();

  const details: [string, string][] = [
    ["Établissement", business],
    ["Prestation", service],
    ["Date", when],
    ["Durée", formatDuration(email.appointment.durationMinutes)],
  ];
  if (!cancelled) {
    details.push([
      "Prix",
      formatPrice(email.appointment.priceCents, email.appointment.currency),
    ]);
  }
  const practical = cancelled ? null : (options.practical ?? null);
  const address = practical?.address ?? email.business.location;
  if (address && !cancelled) {
    details.push(["Adresse", singleLine(address)]);
  }
  const practicalText = practical?.items.length
    ? [
        "",
        "Infos pratiques",
        ...practical.items.flatMap(({ label, lines }) =>
          lines.length === 1
            ? [`${label} : ${lines[0]}`]
            : [`${label} :`, ...lines],
        ),
      ]
    : [];
  const contact = [
    email.business.phone
      ? `par téléphone au ${singleLine(email.business.phone)}`
      : null,
    "en répondant à cet email",
  ]
    .filter(Boolean)
    .join(" ou ");
  const closing = cancelled
    ? `Pour reprendre rendez-vous : ${publicUrl}`
    : `Pour toute autre demande, contactez ${business} ${contact}.`;
  const timezoneNote = `Heures indiquées à l’heure de l’établissement (${email.business.timezone}).`;

  const subject = singleLine(`${headline.subject} – ${business}`);
  const greeting = firstName ? `Bonjour ${firstName},` : "Bonjour,";

  const text = [
    greeting,
    "",
    headline.lead,
    "",
    ...(words.length ? [`Message de ${business} :`, ...words, ""] : []),
    ...details.map(([label, value]) => `${label} : ${value}`),
    ...practicalText,
    "",
    timezoneNote,
    "",
    ...(cancelled
      ? []
      : [
          `Gérer ou annuler mon rendez-vous : ${managementUrl}`,
          "Utilisez l’adresse e-mail de votre réservation. Un code pourra vous être demandé. L’annulation dépend des conditions du rendez-vous.",
          "",
        ]),
    closing,
    ...(cancelled ? [] : ["", `Page de l’établissement : ${publicUrl}`]),
    "",
    `— ${business}`,
  ].join("\n");

  const { title, phrase } = LOOKS[email.type];
  const place = address ? singleLine(address) : null;
  const html = renderCustomerEmail(
    {
      subject,
      preheader: cancelled ? headline.lead : `${when} · ${service}`,
      business,
      title,
      intro: [greeting, headline.lead],
      message: words,
      moment: { at: email.appointment.localStartsAt, service },
      cancelled,
      gestures: cancelled
        ? []
        : [
            ...(place
              ? [
                  {
                    label: "Itinéraire",
                    url: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(place)}`,
                  },
                ]
              : []),
            {
              label: "Mon agenda",
              url: agendaUrl(email, `${service} · ${business}`, place),
            },
            { label: "Déplacer", url: managementUrl },
          ],
      details: [
        { label: "Prestation", lines: [service] },
        {
          label: "Durée",
          lines: [formatDuration(email.appointment.durationMinutes)],
        },
        ...(cancelled
          ? []
          : [
              {
                label: "Prix",
                lines: [
                  formatPrice(
                    email.appointment.priceCents,
                    email.appointment.currency,
                  ),
                ],
              },
              ...(place ? [{ label: "Adresse", lines: [place] }] : []),
              ...(practical?.items ?? []),
            ]),
      ],
      // An unexpected closure keeps its own words.
      phrase: closure ? undefined : phrase,
      button: cancelled
        ? { label: "Reprendre rendez-vous", url: publicUrl }
        : { label: "Gérer ou annuler", url: managementUrl },
      notes: cancelled
        ? ["Une question ? Répondez à cet e-mail."]
        : [
            "Un code pourra vous être demandé, à l’adresse e-mail de votre réservation. L’annulation dépend des conditions du rendez-vous.",
            closing,
          ],
      footer: { note: timezoneNote, url: publicUrl },
    } satisfies CustomerEmail,
    options.look,
  );

  return { subject, text, html };
}

/** Google's own « add to calendar » page, for a mailbox without the attachment. */
function agendaUrl(email: ClaimedEmail, title: string, place: string | null) {
  const utc = (instant: string) =>
    new Date(instant).toISOString().replace(/[-:]|\.\d+/g, "");
  const url = new URL("https://calendar.google.com/calendar/render");
  url.search = new URLSearchParams({
    action: "TEMPLATE",
    text: title,
    dates: `${utc(email.appointment.startsAt)}/${utc(email.appointment.endsAt)}`,
    ...(place ? { location: place } : {}),
  }).toString();
  return url.toString();
}

/** Money returned to her card (docs/CLIENT_PAYMENTS_CONNECT.md). */
export function renderRefund(
  email: RefundEmail,
  options: { look?: EmailLookToSend | null } = {},
): RenderedEmail {
  const business = singleLine(email.business.name);
  const { cents, paidCents, service, firstName, localStartsAt } = email.refund;
  const amount = formatPrice(cents, "EUR");
  const visit = [
    service ? singleLine(service) : null,
    localStartsAt
      ? `${formatLocalDate(localStartsAt)} à ${formatLocalTime(localStartsAt)}`
      : null,
  ].filter(Boolean);
  const greeting = firstName ? `Bonjour ${singleLine(firstName)},` : "Bonjour,";
  const intro = [
    `${business} vous rembourse ${amount}.`,
    email.appointment.id
      ? null
      : "Votre paiement est bien arrivé, mais le rendez-vous n’a pas pu être pris.",
  ].filter((line) => line !== null);
  const kept =
    paidCents > cents
      ? `Vous aviez payé ${formatPrice(paidCents, "EUR")}. ${formatPrice(paidCents - cents, "EUR")} restent à ${business}, selon les conditions acceptées à la réservation.`
      : null;
  const delay =
    "La somme revient sur la carte utilisée pour payer. Selon votre banque, comptez en général 5 à 10 jours ouvrés.";
  const question = "Une question ? Répondez à cet email.";
  const subject = singleLine(`Remboursement de ${amount} – ${business}`);
  return {
    subject,
    text: [
      greeting,
      ...intro,
      visit.length ? `Rendez-vous concerné : ${visit.join(", ")}.` : null,
      kept,
      delay,
      question,
      `— ${business}`,
    ]
      .filter((line) => line !== null)
      .join("\n\n"),
    html: renderCustomerEmail(
      {
        subject,
        preheader: intro[0]!,
        business,
        title: "C’est remboursé.",
        intro: [greeting, ...intro],
        moment: { amount },
        details: visit.length
          ? [{ label: "Rendez-vous concerné", lines: visit as string[] }]
          : [],
        phrase: "refunded",
        notes: [...(kept ? [kept] : []), delay, question],
        footer: {},
      },
      options.look,
    ),
  };
}
