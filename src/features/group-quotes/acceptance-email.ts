import "server-only";

import { after } from "next/server";

import { formatQuoteEuros } from "./model";
import { escapeHtml } from "@/features/notifications/templates/render";
import { getEmailTransport } from "@/features/notifications/transport";
import { EmailTransportError } from "@/features/notifications/transport/types";
import { getPublicEnv } from "@/lib/env/public";
import type { AppSupabaseClient } from "@/lib/supabase/types";

type Rpc = (f: string, a: object) => Promise<{ data: unknown; error: unknown }>;

type AcceptedQuote = {
  quote_id: string;
  claimed_at: string;
  email: string | null;
  business_name: string;
  title: string;
  client_name: string;
  total_cents: number;
  currency: string;
};

export function renderQuoteAcceptedEmail(
  quote: Pick<
    AcceptedQuote,
    "title" | "client_name" | "total_cents" | "currency" | "business_name"
  >,
  link: string,
) {
  const who = quote.client_name || "Votre client(e)";
  const total = formatQuoteEuros(quote.total_cents, quote.currency);
  const subject = `Devis accepté : ${quote.title}`.replace(/[\r\n]+/g, " ");
  const next =
    "Aucun rendez-vous n’est créé automatiquement : pensez à convenir de la date.";
  const text = [
    "Bonjour,",
    "",
    `${who} a accepté votre devis « ${quote.title} » (${total}) pour ${quote.business_name}.`,
    "",
    next,
    "",
    `Voir vos devis : ${link}`,
  ].join("\n");
  const html = `<p>Bonjour,</p><p>${escapeHtml(who)} a accepté votre devis <strong>${escapeHtml(quote.title)}</strong> (${escapeHtml(total)}) pour ${escapeHtml(quote.business_name)}.</p><p>${next}</p><p><a href="${escapeHtml(link)}">Voir vos devis</a></p>`;
  return { subject, text, html };
}

/**
 * Tells the professional a quote was accepted, once: this one, or every one
 * waiting (null, the clock's retry). Same claim and settlement as
 * sendWelcome (platform-billing/welcome.ts). Answers how many were sent.
 */
export async function sendQuoteAcceptedEmails(
  service: AppSupabaseClient,
  quoteId: string | null,
) {
  const email = getEmailTransport();
  if (!email) return 0;
  const rpc = service.rpc.bind(service) as unknown as Rpc;
  const claimed = await rpc("group_quote_claim_acceptance", {
    p_quote_id: quoteId,
  });
  if (claimed.error) throw new Error("quote_acceptance_claim_failed");

  const link = `${getPublicEnv().NEXT_PUBLIC_APP_URL}/app/quotes`;
  let sent = 0;
  for (const quote of claimed.data as AcceptedQuote[]) {
    let delivered = true;
    if (quote.email) {
      try {
        await email.transport.send(
          {
            to: quote.email,
            from: email.from,
            ...renderQuoteAcceptedEmail(quote, link),
            idempotencyKey: `quote-accepted:${quote.quote_id}`,
          },
          AbortSignal.timeout(10_000),
        );
        sent += 1;
      } catch (error) {
        // Refused or unconfirmed: never resent. Otherwise: the clock retries.
        delivered =
          error instanceof EmailTransportError && error.outcome !== "retry";
        console.error("Quote acceptance email not sent.");
      }
    }
    const settled = await rpc("group_quote_settle_acceptance", {
      p_quote_id: quote.quote_id,
      p_claimed_at: quote.claimed_at,
      p_sent: delivered,
    });
    if (settled.error || settled.data !== true) {
      console.error("Quote acceptance settled late.");
    }
  }
  return sent;
}

/** After the customer was answered: a failure here never reaches her. */
export function kickQuoteAcceptedEmail(
  service: AppSupabaseClient,
  quoteId: string,
) {
  after(async () => {
    try {
      await sendQuoteAcceptedEmails(service, quoteId);
    } catch {
      console.error("Quote acceptance emails not sent.");
    }
  });
}
