// Stripe's own forms, shown inside Higani: identity and IBAN are typed in
// Stripe's frame and never seen by this site. As for the card fields, the
// script is only fetched when needed, from Stripe's address as they require.

import type { UiError, UiResult } from "@/features/auth/client/call-action";
import { tokensOf } from "@/features/public-booking/client/card-fields";
import { connectPublishableKey } from "@/lib/env/public";

import type { ConnectAnswer, ConnectInput } from "./contracts";

const SCRIPT = "https://connect-js.stripe.com/v1.0/connect.js";
const TOKENS = "https://api.stripe.com/v2/core/account_tokens";
/** The one the server uses (stripe-api.ts, server only). */
const VERSION = "2026-12-16.endive";

type StripeElement = HTMLElement & {
  setOnLoaderStart(handler: () => void): void;
  setOnLoadError(handler: () => void): void;
  setOnExit?(handler: () => void): void;
};
type Connect = {
  init?(options: object): { create(tag: string): StripeElement };
  onLoad?: () => void;
};

export type Pro = {
  /** Shown to Stripe only: never sent to Higani's server from here. */
  email: string;
  name: string;
  kind: "individual" | "company";
};
export type StripeForm = {
  node: HTMLElement;
  /** First time or unfinished; then the payments, or a new IBAN or address. */
  form: "onboarding" | "payments" | "management";
  pro: Pro;
  onShown: () => void;
  onExit: () => void;
  /** Each session says it: the balance is below zero, or no longer. */
  onOwing: (owing: boolean) => void;
  /** Nothing is shown. Once a form is on screen, Stripe says its own errors. */
  onFail: (error: UiError) => void;
};
type Ask = (input: ConnectInput) => Promise<UiResult<ConnectAnswer>>;

const TAGS = {
  onboarding: ["account-onboarding"],
  payments: ["payments"],
  management: ["notification-banner", "account-management"],
};
const unavailable: UiError = { code: "booking_unavailable" };
const connect = () => (window as { StripeConnect?: Connect }).StripeConnect;
let loading: Promise<Required<Pick<Connect, "init">>> | null = null;

function loadConnect() {
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.async = true;
    // Stripe calls it once its own code is ready, after the script's load.
    (window as { StripeConnect?: Connect }).StripeConnect = {
      onLoad: () => resolve(connect() as Required<Pick<Connect, "init">>),
    };
    script.onerror = () => {
      // Forgotten, so that trying again fetches it again.
      loading = null;
      script.remove();
      reject(new Error("stripe_unavailable"));
    };
    document.head.append(script);
  });
  return loading;
}

/** The pro's name and e-mail, given to Stripe straight from the browser. */
async function accountToken(key: string, { email, name, kind }: Pro) {
  const answer = await fetch(TOKENS, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Stripe-Version": VERSION,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      contact_email: email,
      display_name: name,
      identity: { entity_type: kind },
    }),
  });
  const { id } = (await answer.json()) as { id?: unknown };
  if (!answer.ok || typeof id !== "string") throw new Error("token_refused");
  return id;
}

/** One session for Stripe's form; the account is opened the first time. */
export async function openSession(
  key: string,
  pro: Pro,
  ask: Ask,
): Promise<UiResult<{ clientSecret: string; owing: boolean }>> {
  let answer = await ask({ form: true });
  if (answer.ok && !answer.data.opened) {
    let token: string;
    try {
      token = await accountToken(key, pro);
    } catch {
      return { ok: false, error: unavailable };
    }
    answer = await ask({ accountToken: token, form: true });
  }
  if (!answer.ok) return answer;
  const { clientSecret, owing = false } = answer.data;
  return clientSecret
    ? { ok: true, data: { clientSecret, owing } }
    : { ok: false, error: unavailable };
}

/** Stripe's form dressed like the room; returns what takes it away. */
export function openStripeForm(
  { node, form, pro, onShown, onExit, onOwing, onFail }: StripeForm,
  ask: Ask,
) {
  let gone = false;
  let shown = false;
  const fail = (error: UiError) => {
    if (gone || shown) return;
    gone = true;
    onFail(error);
  };
  const key = connectPublishableKey();

  async function open(cardKey: string) {
    const stripe = await loadConnect();
    // Left meanwhile: no account is opened for nothing.
    if (gone) return;
    const colour = tokensOf(node);
    const variables = {
      colorPrimary: colour("--accent"),
      colorBackground: colour("--paper-raised"),
      colorText: colour("--ink"),
      colorSecondaryText: colour("--ink-soft"),
      colorBorder: colour("--line"),
      colorDanger: colour("--danger"),
      buttonPrimaryColorBackground: colour("--ink"),
      buttonPrimaryColorBorder: colour("--ink"),
      buttonPrimaryColorText: colour("--paper-raised"),
      fontFamily: "system-ui, sans-serif",
      // Under 16 px, an iPhone zooms into the field.
      fontSizeBase: "16px",
      borderRadius: "12px",
    };
    const instance = stripe.init({
      publishableKey: cardKey,
      locale: "fr-FR",
      appearance: {
        variables: Object.fromEntries(
          Object.entries(variables).filter(([, value]) => value),
        ),
      },
      // Asked again by Stripe when a session ends: always a new one.
      fetchClientSecret: async () => {
        const session = await openSession(cardKey, pro, ask);
        if (session.ok) {
          if (!gone) onOwing(session.data.owing);
          return session.data.clientSecret;
        }
        fail(session.error);
        return undefined;
      },
    });
    for (const tag of TAGS[form]) {
      const element = instance.create(tag);
      element.setOnLoaderStart(() => {
        if (gone) return;
        shown = true;
        onShown();
      });
      element.setOnLoadError(() => fail(unavailable));
      element.setOnExit?.(() => {
        if (!gone) onExit();
      });
      node.append(element);
    }
  }

  if (key) void open(key).catch(() => fail(unavailable));
  else queueMicrotask(() => fail(unavailable));
  return () => {
    gone = true;
    // Not `logout()`: it would end the pro's Stripe sign-in each time.
    node.replaceChildren();
  };
}
