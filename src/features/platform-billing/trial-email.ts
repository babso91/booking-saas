import "server-only";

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
) {
  const date = new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "long",
    timeZone: "Europe/Paris",
  }).format(new Date(endsAt));
  const [subject, lines] =
    kind === "soon"
      ? [
          `Ton essai Higani se termine le ${date}`,
          [
            `Ton essai gratuit se termine le ${date}.`,
            "Pour que ta page continue de prendre des réservations, choisis ta formule avant cette date. Sans choix de ta part, rien n’est prélevé.",
          ],
        ]
      : [
          "Ta page ne prend plus de réservations",
          [
            "Ton essai gratuit est terminé. Rien n’a été prélevé.",
            "Ta page ne prend plus de nouvelles réservations. Tes rendez-vous déjà pris, ton agenda et tes fiches clients restent là, et rien n’est supprimé.",
            "Ta page rouvre dès que tu choisis ta formule.",
            "Et sinon, alors, t’as kiffé ou pas du tout ? Dis-le-nous dans ton espace : c’est comme ça qu’on améliore Higani.",
          ],
        ];
  const url = `${appUrl}/app/abonnement`;
  return {
    subject,
    text: [...lines, `Choisir ma formule : ${url}`, "L’équipe Higani"].join(
      "\n\n",
    ),
    html: `<!doctype html><html lang="fr"><body style="margin:0;padding:32px 16px;background:#F3F1EC;font-family:Helvetica,Arial,sans-serif;font-size:16px;line-height:24px;color:#0A0A0C;"><div style="max-width:560px;margin:0 auto;">${lines
      .map((line) => `<p>${line}</p>`)
      .join(
        "",
      )}<p><a href="${url}" style="display:inline-block;padding:13px 26px;border-radius:999px;background:#0A0A0C;color:#FFFFFF;text-decoration:none;font-weight:bold;">Choisir ma formule</a></p><p>L’équipe Higani</p></div></body></html>`,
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
            from: email.from,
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
