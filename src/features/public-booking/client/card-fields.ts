// The card fields: Stripe's own, in Stripe's own frame. What she types there
// is never seen by this site. Stripe's script is only fetched when a card is
// asked, from Stripe's address as they require (never a copy).

const SCRIPT = "https://js.stripe.com/endive/stripe.js";

type Intent = { status?: string };
type StripeError = {
  type?: string;
  message?: string;
  payment_intent?: Intent;
  setup_intent?: Intent;
};
type Outcome = {
  error?: StripeError;
  paymentIntent?: Intent;
  setupIntent?: Intent;
};
type PaymentElement = {
  mount(node: HTMLElement): void;
  on(event: "ready" | "loaderror", handler: () => void): void;
  destroy(): void;
};
type Elements = {
  create(type: "payment", options: object): PaymentElement;
};
type Stripe = {
  elements(options: object): Elements;
  confirmPayment(options: object): Promise<Outcome>;
  confirmSetup(options: object): Promise<Outcome>;
  retrievePaymentIntent(clientSecret: string): Promise<Outcome>;
};
type StripeFactory = (key: string, options: object) => Stripe;

/**
 * `refused`: her card was not accepted, for sure: she may try again.
 * `unknown`: no usable answer, the payment may have gone through.
 */
export type CardAnswer =
  | { status: "accepted" }
  | { status: "refused"; message: string | null }
  | { status: "unknown" };

export type CardFields = {
  confirm(): Promise<CardAnswer>;
  destroy(): void;
};

/** What Stripe's answer says for sure, and nothing more. */
export function answerOf({
  error,
  paymentIntent,
  setupIntent,
}: Outcome): CardAnswer {
  // Written for her: Stripe's other errors speak to developers.
  if (error?.type === "card_error" || error?.type === "validation_error")
    return { status: "refused", message: error.message ?? null };
  const intent = error
    ? (error.payment_intent ?? error.setup_intent)
    : (paymentIntent ?? setupIntent);
  // Waiting for a card again (her bank's check failed or was left): nothing
  // went through.
  if (intent?.status === "requires_payment_method")
    return { status: "refused", message: null };
  return !error &&
    (intent?.status === "succeeded" || intent?.status === "processing")
    ? { status: "accepted" }
    : { status: "unknown" };
}

const factory = () => (window as { Stripe?: StripeFactory }).Stripe;
let loading: Promise<StripeFactory> | null = null;

function loadStripe() {
  const present = factory();
  if (present) return Promise.resolve(present);
  loading ??= new Promise<StripeFactory>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.async = true;
    const fail = () => {
      // Forgotten, so that trying again fetches it again.
      loading = null;
      script.remove();
      reject(new Error("stripe_unavailable"));
    };
    script.onload = () => {
      const loaded = factory();
      if (loaded) resolve(loaded);
      else fail();
    };
    script.onerror = fail;
    document.head.append(script);
  });
  return loading;
}

/** Any CSS colour as Stripe takes them (#rrggbb), or undefined. */
function hexOf(colour: string) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  if (!pen) return undefined;
  pen.fillStyle = colour;
  pen.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0, a = 0] = pen.getImageData(0, 0, 1, 1).data;
  return a < 255
    ? undefined
    : `#${[r, g, b].map((part) => part.toString(16).padStart(2, "0")).join("")}`;
}

/** Reads the colours of the page around `node`, for Stripe's own frames. */
export function tokensOf(node: HTMLElement) {
  const probe = document.createElement("span");
  // Reduced motion gives everything a 1 ms transition: each colour would be
  // read as the one before.
  probe.style.setProperty("transition", "none", "important");
  return (name: string) => {
    node.append(probe);
    probe.style.color = `var(${name})`;
    const colour = hexOf(getComputedStyle(probe).color);
    probe.remove();
    return colour;
  };
}

/** The fields dressed like the page around them. */
function lookOf(node: HTMLElement) {
  const token = tokensOf(node);
  const variables = {
    colorPrimary: token("--accent"),
    colorBackground: token("--paper-raised"),
    colorText: token("--ink"),
    colorTextSecondary: token("--ink-soft"),
    colorDanger: token("--danger"),
    fontFamily: "system-ui, sans-serif",
    // Under 16 px, an iPhone zooms into the field.
    fontSizeBase: "16px",
    borderRadius: "12px",
  };
  return {
    theme: "stripe",
    variables: Object.fromEntries(
      Object.entries(variables).filter(([, value]) => value),
    ),
  };
}

const stripeOf = async (cardKey: string, account: string) =>
  (await loadStripe())(cardKey, { stripeAccount: account, locale: "fr" });

/**
 * Whether a payment opened earlier already went through: its card is then
 * not asked again. A doubt says no: Stripe never takes the same one twice.
 */
export async function alreadyPaid({
  cardKey,
  account,
  clientSecret,
}: {
  cardKey: string;
  account: string;
  clientSecret: string;
}) {
  try {
    const stripe = await stripeOf(cardKey, account);
    return (
      answerOf(await stripe.retrievePaymentIntent(clientSecret)).status ===
      "accepted"
    );
  } catch {
    return false;
  }
}

export async function openCardFields({
  node,
  cardKey,
  account,
  clientSecret,
  mode,
  onReady,
  onFail,
}: {
  node: HTMLElement;
  cardKey: string;
  account: string;
  clientSecret: string;
  mode: "deposit" | "card_hold";
  onReady: () => void;
  onFail: () => void;
}): Promise<CardFields> {
  const stripe = await stripeOf(cardKey, account);
  const elements = stripe.elements({ clientSecret, appearance: lookOf(node) });
  const element = elements.create("payment", {
    layout: "tabs",
    // Card only: what the salon's rule and the server are made for.
    wallets: { applePay: "never", googlePay: "never", link: "never" },
  });
  element.on("ready", onReady);
  element.on("loaderror", onFail);
  element.mount(node);
  return {
    destroy: () => element.destroy(),
    async confirm() {
      let outcome: Outcome;
      try {
        const options = {
          elements,
          redirect: "if_required",
          confirmParams: {
            return_url: window.location.origin + window.location.pathname,
          },
        };
        outcome = await (mode === "deposit"
          ? stripe.confirmPayment(options)
          : stripe.confirmSetup(options));
      } catch {
        return { status: "unknown" };
      }
      return answerOf(outcome);
    },
  };
}

const RETURNED = [
  "payment_intent",
  "payment_intent_client_secret",
  "setup_intent",
  "setup_intent_client_secret",
  "redirect_status",
];

/** What a bank's page left in the address is removed, never trusted. */
export function cleanAddress() {
  const url = new URL(window.location.href);
  if (!RETURNED.some((name) => url.searchParams.has(name))) return;
  for (const name of RETURNED) url.searchParams.delete(name);
  window.history.replaceState(window.history.state, "", url);
}
