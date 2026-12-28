import { formatPrice } from "@/features/agenda/client/money";
import { hubAppointmentPath, hubSignInHref } from "@/features/client-hub/links";
import { weekdayOfLocalDate } from "@/lib/time/local-date";

import type { EmailLookToSend } from "../look/data";
import type {
  ClaimedEmail,
  EmailType,
  RefundEmail,
} from "../schemas/claimed-email";
import type { EmailPractical } from "./practical";

// Customer emails, in French, addressed with "vous" like the booking page.
// Every value comes from the claimed email (the business's own data and
// this appointment's snapshots): no CRM field (notes, other appointments,
// loyalty) is ever read. An unexpected closure adds its reason and the
// professional's own words to her customers. Plain text is the reference; the HTML version
// escapes every interpolated value. The management link resumes this exact
// appointment after email-code verification. It never grants access by itself.

export type RenderedEmail = { subject: string; text: string; html: string };

const WEEKDAYS = [
  "dimanche",
  "lundi",
  "mardi",
  "mercredi",
  "jeudi",
  "vendredi",
  "samedi",
];
const MONTHS = [
  "janvier",
  "février",
  "mars",
  "avril",
  "mai",
  "juin",
  "juillet",
  "août",
  "septembre",
  "octobre",
  "novembre",
  "décembre",
];

/** "samedi 24 octobre 2026", from a business wall clock "YYYY-MM-DDTHH:MM". */
export function formatLocalDate(wallClock: string) {
  const date = wallClock.slice(0, 10);
  const [year, month, day] = date.split("-").map(Number);
  return `${WEEKDAYS[weekdayOfLocalDate(date)]} ${day} ${MONTHS[month! - 1]} ${year}`;
}

/** "9 h 30", "14 h". */
export function formatLocalTime(wallClock: string) {
  const [hours, minutes] = wallClock.slice(11, 16).split(":");
  const h = String(Number(hours));
  return minutes === "00" ? `${h} h` : `${h} h ${minutes}`;
}

/** "45 min", "1 h", "1 h 30". */
export function formatDuration(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, "0")}`;
}

/** One line of text: control characters (CR, LF…) become spaces. */
export function singleLine(value: string) {
  return value
    .replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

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
    /** The look she chose; null: the default model. Not drawn yet. */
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
  const practicalHtml = practical?.items.length
    ? `<p style="margin-bottom:4px"><strong>Infos pratiques</strong></p>
<table role="presentation" cellpadding="4" cellspacing="0">
${practical.items
  .map(
    ({ label, lines }) =>
      `<tr><td style="color:#666;vertical-align:top">${escapeHtml(label)}</td><td>${lines.map(escapeHtml).join("<br>")}</td></tr>`,
  )
  .join("\n")}
</table>
`
    : "";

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

  const html = `<!doctype html>
<html lang="fr">
<body style="font-family:Arial,Helvetica,sans-serif;color:#1f1f1f;line-height:1.5">
<p>${escapeHtml(greeting)}</p>
<p>${escapeHtml(headline.lead)}</p>
${words.length ? `<p>${escapeHtml(`Message de ${business} :`)}<br>${words.map(escapeHtml).join("<br>")}</p>\n` : ""}<table role="presentation" cellpadding="4" cellspacing="0">
${details
  .map(
    ([label, value]) =>
      `<tr><td style="color:#666">${escapeHtml(label)}</td><td><strong>${escapeHtml(value)}</strong></td></tr>`,
  )
  .join("\n")}
</table>
${practicalHtml}<p style="color:#666;font-size:13px">${escapeHtml(timezoneNote)}</p>
${cancelled ? "" : `<p><a href="${escapeHtml(managementUrl)}" style="display:inline-block;padding:12px 18px;background:#97493a;color:#ffffff;border-radius:8px;text-decoration:none;font-weight:bold">Gérer ou annuler mon rendez-vous</a></p><p style="color:#666;font-size:13px">Utilisez l’adresse e-mail de votre réservation. Un code pourra vous être demandé. L’annulation dépend des conditions du rendez-vous.</p>`}
<p>${escapeHtml(cancelled ? "Pour reprendre rendez-vous :" : closing)}${
    cancelled
      ? ` <a href="${escapeHtml(publicUrl)}">${escapeHtml(publicUrl)}</a>`
      : ""
  }</p>
${
  cancelled
    ? ""
    : `<p><a href="${escapeHtml(publicUrl)}">Page de l’établissement</a></p>`
}
<p>— ${escapeHtml(business)}</p>
</body>
</html>`;

  return { subject, text, html };
}

/** Money returned to her card (docs/CLIENT_PAYMENTS_CONNECT.md). */
export function renderRefund(
  email: RefundEmail,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- drawn by the interface's templates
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
  const lines = [
    firstName ? `Bonjour ${singleLine(firstName)},` : "Bonjour,",
    `${business} vous rembourse ${amount}.`,
    email.appointment.id
      ? null
      : "Votre paiement est bien arrivé, mais le rendez-vous n’a pas pu être pris.",
    visit.length ? `Rendez-vous concerné : ${visit.join(", ")}.` : null,
    paidCents > cents
      ? `Vous aviez payé ${formatPrice(paidCents, "EUR")}. ${formatPrice(paidCents - cents, "EUR")} restent à ${business}, selon les conditions acceptées à la réservation.`
      : null,
    "La somme revient sur la carte utilisée pour payer. Selon votre banque, comptez en général 5 à 10 jours ouvrés.",
    "Une question ? Répondez à cet email.",
    `— ${business}`,
  ].filter((line) => line !== null);
  return {
    subject: singleLine(`Remboursement de ${amount} – ${business}`),
    text: lines.join("\n\n"),
    html: `<!doctype html>
<html lang="fr">
<body style="font-family:Arial,Helvetica,sans-serif;color:#1f1f1f;line-height:1.5">
${lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("\n")}
</body>
</html>`,
  };
}
