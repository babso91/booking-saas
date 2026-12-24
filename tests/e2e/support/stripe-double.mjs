// Preloaded in the e2e servers (NODE_OPTIONS): answers their calls to
// Stripe's API in its place, nothing leaves this machine. Each new request
// is written down for the tests (support/stripe.ts).
import { createHash } from "node:crypto";
import { appendFileSync, readFileSync } from "node:fs";

const real = globalThis.fetch;
const PREFIX = {
  customers: "cus_",
  payment_intents: "pi_",
  setup_intents: "seti_",
  refunds: "re_",
};

globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.hostname !== "api.stripe.com") return real(input, init);
  const kind = url.pathname.replace("/v1/", "");
  const headers = new Headers(init?.headers);
  const key = headers.get("idempotency-key");
  if (init?.method !== "POST" || !PREFIX[kind] || !key)
    return Response.json({ error: { message: url.pathname } }, { status: 404 });
  const id =
    PREFIX[kind] + createHash("sha256").update(key).digest("hex").slice(0, 24);
  const fields = Object.fromEntries(new URLSearchParams(String(init.body)));
  const sent = { id, kind, account: headers.get("stripe-account"), fields };
  const log = process.env.STRIPE_DOUBLE_LOG;
  // As Stripe does: the same key gives the same answer, made once.
  if (!readFileSync(log, "utf8").includes(`"${id}"`))
    appendFileSync(log, JSON.stringify(sent) + "\n");
  return Response.json({
    id,
    client_secret: `${id}_secret_double`,
    status:
      kind === "refunds" || fields.confirm === "true"
        ? "succeeded"
        : "requires_payment_method",
  });
};
