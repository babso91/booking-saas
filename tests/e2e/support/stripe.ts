import { createHmac, randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { BrowserContext } from "playwright";

// Stripe played by the tests, on both sides: its API for the servers
// (stripe-double.mjs), its card form for the browser, and its signed events.
// The application runs unchanged; only a real test account proves the rest
// (3-D Secure, real cards, real refunds).

const LOG = join(tmpdir(), "higani-e2e-stripe.jsonl");
const WEBHOOK_SECRET = "whsec_e2e_not_a_real_one";
const CRON_SECRET = "e2e-cron-secret-not-a-real-one-000000";

/** The servers' environment: recognised as test keys, worth nothing. */
export function stripeEnv() {
  writeFileSync(LOG, "");
  return {
    NODE_OPTIONS: `--import ${new URL("./stripe-double.mjs", import.meta.url)}`,
    STRIPE_DOUBLE_LOG: LOG,
    STRIPE_CONNECT_SECRET_KEY: "sk_test_double",
    STRIPE_CONNECT_WEBHOOK_SECRET: WEBHOOK_SECRET,
    NEXT_PUBLIC_STRIPE_CONNECT_PUBLISHABLE_KEY: "pk_test_double",
    CRON_SECRET,
  };
}

type Sent = {
  id: string;
  kind: string;
  account: string;
  fields: Record<string, string>;
};
/** What the servers asked Stripe for this account, in order. */
export const sentToStripe = (account: string) =>
  readFileSync(LOG, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Sent)
    .filter((sent) => sent.account === account);

/** Stripe's signed word that this payment went through. */
async function tellPaid(origin: string, account: string, id: string) {
  const sent = sentToStripe(account).find((made) => made.id === id)!;
  const { amount, currency, application_fee_amount, ...rest } = sent.fields;
  const metadata = Object.fromEntries(
    Object.entries(rest).flatMap(([name, value]) => {
      const key = /^metadata\[(.+)\]$/.exec(name)?.[1];
      return key ? [[key, value]] : [];
    }),
  );
  const body = JSON.stringify({
    id: "evt_" + randomUUID(),
    type: "payment_intent.succeeded",
    account,
    livemode: false,
    data: {
      object: {
        id,
        object: "payment_intent",
        status: "succeeded",
        amount: Number(amount),
        amount_received: Number(amount),
        application_fee_amount: Number(application_fee_amount),
        currency,
        metadata,
      },
    },
  });
  const t = Math.floor(Date.now() / 1000);
  const v1 = createHmac("sha256", WEBHOOK_SECRET)
    .update(`${t}.${body}`)
    .digest("hex");
  const answer = await fetch(`${origin}/api/webhooks/stripe-connect`, {
    method: "POST",
    headers: { "stripe-signature": `t=${t},v1=${v1}` },
    body,
  });
  if (answer.status !== 204) throw new Error(`webhook: ${answer.status}`);
}

/** Stripe's card form in this browser: the first card is refused. */
export async function playCardForm(
  context: BrowserContext,
  origin: string,
  account: string,
) {
  let refuse = true;
  await context.exposeFunction("stripeDouble", async (secret: string) => {
    if (refuse) {
      refuse = false;
      return {
        error: { type: "card_error", message: "Votre carte a été refusée." },
      };
    }
    await tellPaid(origin, account, secret.split("_secret_")[0]!);
    return { paymentIntent: { status: "succeeded" } };
  });
  await context.route("https://js.stripe.com/**", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `window.Stripe = () => ({
        elements: ({ clientSecret }) => ({
          clientSecret,
          create: () => ({
            on: (event, handler) => event === "ready" && setTimeout(handler),
            mount: (node) => (node.textContent = "Carte de test"),
            destroy: () => {},
          }),
        }),
        confirmPayment: ({ elements }) => stripeDouble(elements.clientSecret),
        retrievePaymentIntent: async () => ({
          paymentIntent: { status: "requires_payment_method" },
        }),
      });`,
    }),
  );
}

/** The scheduled job that sends refunds and fees. */
export async function runPayments(origin: string) {
  const answer = await fetch(`${origin}/api/cron/client-payments`, {
    method: "POST",
    headers: { authorization: `Bearer ${CRON_SECRET}` },
  });
  if (!answer.ok) throw new Error(`cron: ${answer.status}`);
}
