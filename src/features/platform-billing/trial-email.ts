import "server-only";

import {
  accountSender,
  renderHiganiEmail,
} from "@/features/notifications/templates/higani";
import { getEmailTransport } from "@/features/notifications/transport";
import { EmailTransportError } from "@/features/notifications/transport/types";
import { getPublicEnv } from "@/lib/env/public";
import { getStripeEnv } from "@/lib/env/server";
import { databaseException } from "@/lib/supabase/errors";
import type { AppSupabaseClient } from "@/lib/supabase/types";

/** The two emails of the free trial: three days before its end, and once the page stopped. */
export function trialEmail(
  kind: "soon" | "ended",
  endsAt: string,
  appUrl: string,
  now = Date.now(),
) {
  const date = new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "long",
    timeZone: "Europe/Paris",
  }).format(new Date(endsAt));
  const url = `${appUrl}/app/abonnement`;
  // A late clock may send it closer to the end: it never says 3 days then.
  const inTime = new Date(endsAt).getTime() - now > 2 * 86_400_000;
  const mail =
    kind === "soon"
      ? {
          subject: `Ton essai Higani se termine le ${date}`,
          preheader: "Sans choix de ta part, rien n’est prélevé.",
          ...(inTime
            ? {
                header: { name: "essai" as const, alt: "J-3" },
                title: "Plus que 3 jours.",
              }
            : { title: "C’est bientôt la fin." }),
          italic: "On continue ?",
          lines: [
            `Ton essai gratuit se termine le ${date}. Pour que ta page continue de prendre des réservations, choisis ta formule avant cette date.`,
          ],
          button: { label: "Choisir ma formule", url },
          note: "Sans choix de ta part, rien n’est prélevé.",
        }
      : {
          subject: "Ta page ne prend plus de réservations",
          preheader: "Rien n’a été prélevé, et rien n’est supprimé.",
          title: "Ta page dort.",
          italic: "Tout est encore là.",
          lines: [
            "Ton essai gratuit est terminé, et rien n’a été prélevé.",
            "Ta page ne prend plus de nouvelles réservations. Tes rendez-vous déjà pris, ton agenda et tes fiches clients restent là, et rien n’est supprimé.",
          ],
          button: { label: "Réveiller ma page", url },
          note: "Ta page rouvre dès que tu choisis ta formule. Et sinon, alors, t’as kiffé ou pas du tout ? Dis-le-nous dans ton espace : c’est comme ça qu’on améliore Higani.",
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

/** Sends the ones due (the clock). A refused one is not sent again; answers how many left. */
export async function sendTrialEmails(service: AppSupabaseClient) {
  const email = getEmailTransport();
  // They ask to choose a plan: not before one can be paid.
  if (!email || !getStripeEnv()) return 0;
  const { data, error } = await service.rpc("platform_claim_trial_emails");
  if (error) throw databaseException(error);
  let sent = 0;
  for (const row of data) {
    const kind = row.kind as "soon" | "ended";
    if (row.email) {
      try {
        await email.transport.send(
          {
            to: row.email,
            from: accountSender(email.from),
            ...trialEmail(
              kind,
              row.ends_at,
              getPublicEnv().NEXT_PUBLIC_APP_URL,
            ),
            idempotencyKey: `trial:${kind}:${row.business_id}`,
          },
          AbortSignal.timeout(10_000),
        );
        sent += 1;
      } catch (failure) {
        if (
          !(failure instanceof EmailTransportError) ||
          failure.outcome === "retry"
        ) {
          console.error("Trial email to retry.");
          continue;
        }
      }
    }
    const settled = await service.rpc("platform_settle_trial_email", {
      p_business_id: row.business_id,
      p_kind: kind,
    });
    if (settled.error) console.error("Trial email not settled.");
  }
  return sent;
}
