import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { describe, expect, inject, it } from "vitest";

import type { Database } from "@/types/database.generated";

import { inviteAccount } from "./support/beta";

// The auth and onboarding screens of the UI branch, served by `next start`
// against the real local Supabase stack: every route lands on the right
// page, and guarded routes answer with a redirect before any private markup.

const env = inject("e2e");
const APP = env.appUrl;
const PASSWORD = "correct-horse-battery";

/** Cookies of one browser on the app origin. */
class Browser {
  private readonly cookies = new Map<string, string>();

  header() {
    return [...this.cookies]
      .map(([name, value]) => `${name}=${value}`)
      .join("; ");
  }

  supabase() {
    return createServerClient<Database>(env.apiUrl, env.anonKey, {
      cookies: {
        getAll: () =>
          [...this.cookies].map(([name, value]) => ({ name, value })),
        setAll: (list) =>
          list.forEach(({ name, value, options }) =>
            !value || options?.maxAge === 0
              ? this.cookies.delete(name)
              : this.cookies.set(name, value),
          ),
      },
    });
  }

  async get(path: string) {
    const response = await fetch(new URL(path, APP), {
      redirect: "manual",
      headers: { cookie: this.header() },
    });
    return {
      status: response.status,
      location: response.headers.get("location"),
      setCookies: response.headers.getSetCookie(),
      html: await response.text(),
    };
  }
}

const admin = createClient<Database>(env.apiUrl, env.serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

/** A confirmed account signed in in a fresh browser. */
async function signedInBrowser({ invited = true } = {}) {
  const email = `ui-${randomUUID().slice(0, 8)}@test.local`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
  });
  expect(error).toBeNull();
  // An invited professional (private beta).
  if (invited) await inviteAccount(email, data.user!.id);

  const browser = new Browser();
  const signIn = await browser
    .supabase()
    .auth.signInWithPassword({ email, password: PASSWORD });
  expect(signIn.error).toBeNull();
  return { browser, email };
}

// Text that only exists in the body of each private page (titles live in
// <head> metadata and are not private).
const PRIVATE_BODIES = [
  "Chargement de l’agenda", // /app
  "Chargement de ton espace", // /onboarding
  "Ton espace est prêt.", // /app/welcome
];

function expectRedirect(
  response: { status: number; location: string | null; html: string },
  to: string,
) {
  expect(response.status).toBe(307);
  expect(new URL(response.location!, APP).pathname).toBe(to);
  // Nothing of the private pages is rendered into the redirect response.
  for (const body of PRIVATE_BODIES) expect(response.html).not.toContain(body);
}

describe("UI routes against the real backend", () => {
  it("signed out: auth screens are shown, private ones redirect to /login", async () => {
    const browser = new Browser();

    const login = await browser.get("/login");
    expect(login.status).toBe(200);
    expect(login.html).toContain("Bon retour.");

    // Without an invitation, the private beta is said, with no form.
    const signup = await browser.get("/signup");
    expect(signup.status).toBe(200);
    expect(signup.html).toContain("ouvre le lien personnel");
    expect(signup.html).not.toContain("Créer mon compte");
    // With one, the form (the server checks the token on submit).
    const invited = await browser.get("/signup?invitation=inv_example");
    expect(invited.status).toBe(200);
    expect(invited.html).toContain("Créer mon compte");

    expectRedirect(await browser.get("/app"), "/login");
    expectRedirect(await browser.get("/app/welcome"), "/login");
    expectRedirect(await browser.get("/onboarding"), "/login");

    // Public booking page for an unknown slug: rendered or "not found",
    // never a redirect to /login and never a server error.
    expect([200, 404]).toContain((await browser.get("/b/nobody-here")).status);
  });

  it("signed in without beta access: told before any onboarding step", async () => {
    const { browser } = await signedInBrowser({ invited: false });

    const onboarding = await browser.get("/onboarding");
    expect(onboarding.status).toBe(200);
    expect(onboarding.html).toContain("Ton compte attend son");
    expect(onboarding.html).not.toContain("Chargement de ton espace");
    expectRedirect(await browser.get("/app"), "/onboarding");
  });

  it("signed in without business: only /onboarding is reachable", async () => {
    const { browser } = await signedInBrowser();

    const onboarding = await browser.get("/onboarding");
    expect(onboarding.status).toBe(200);
    expect(onboarding.html).toContain("Chargement de ton espace");

    expectRedirect(await browser.get("/login"), "/onboarding");
    expectRedirect(await browser.get("/signup"), "/onboarding");
    expectRedirect(await browser.get("/app"), "/onboarding");
    expectRedirect(await browser.get("/app/welcome"), "/onboarding");
  });

  it("onboarded: /app is reachable and auth screens send the user there", async () => {
    const { browser } = await signedInBrowser();

    // Same payload shape as the UI sends through completeOnboardingAction.
    const slug = `studio-mila-${randomUUID().slice(0, 6)}`;
    const { error } = await browser.supabase().rpc("complete_onboarding", {
      p_first_name: "Mila",
      p_last_name: "Laurent",
      p_business_name: "Studio Mila",
      p_slug: slug,
      p_timezone: "Europe/Paris",
      p_phone: "06 12 34 56 78",
      p_minimum_booking_notice_minutes: 120,
      p_maximum_booking_advance_days: 90,
      p_buffer_minutes: 10,
    });
    expect(error).toBeNull();

    const app = await browser.get("/app");
    expect(app.status).toBe(200);
    expect(app.html).toContain("Chargement de l’agenda");
    expect((await browser.get("/app/welcome")).html).toContain(
      "Ton espace est prêt.",
    );
    expectRedirect(await browser.get("/onboarding"), "/app");
    expectRedirect(await browser.get("/login"), "/app");
    expectRedirect(await browser.get("/signup"), "/app");

    // The business's public page answers 200 to anyone, signed in or not.
    for (const visitor of [browser, new Browser()]) {
      const page = await visitor.get(`/b/${slug}`);
      expect(page.status).toBe(200);
      expect(page.html).toContain(slug);
    }
  });

  it("Supabase Auth down: /indisponible, never /login; her cookies survive; once Auth is back, the same session", async () => {
    const { browser } = await signedInBrowser();
    const { error } = await browser.supabase().rpc("complete_onboarding", {
      p_first_name: "Mila",
      p_last_name: "Laurent",
      p_business_name: "Studio Mila",
      p_slug: `studio-outage-${randomUUID().slice(0, 6)}`,
      p_timezone: "Europe/Paris",
      p_phone: "06 12 34 56 78",
      p_minimum_booking_notice_minutes: 120,
      p_maximum_booking_advance_days: 90,
      p_buffer_minutes: 10,
    });
    expect(error).toBeNull();
    const cookiesBefore = browser.header();

    // This checkout's own stack, never another one running beside it.
    const auth = `supabase_auth_${
      /^project_id = "(.+)"$/m.exec(
        readFileSync("supabase/config.toml", "utf8"),
      )![1]
    }`;
    const health = async () => {
      try {
        const response = await fetch(`${env.apiUrl}/auth/v1/health`, {
          headers: { apikey: env.anonKey },
          signal: AbortSignal.timeout(1000),
        });
        return response.status;
      } catch {
        return 0;
      }
    };
    execFileSync("docker", ["stop", auth], { stdio: "ignore" });
    try {
      // The gateway first waits for the stopped upstream, then answers 5xx
      // at once: wait for that (bounded), never for an arbitrary delay.
      let attempts = 0;
      while ((await health()) < 500) {
        if (++attempts > 120) throw new Error("Auth never reported down");
      }

      for (const path of ["/app", "/app/welcome", "/onboarding", "/login"]) {
        const page = await browser.get(path);
        expectRedirect(page, "/indisponible");
        // No session cookie is deleted.
        expect(
          page.setCookies.filter(
            (line) =>
              line.startsWith("sb-") && /max-age=0|^sb-[^=]+=;/i.test(line),
          ),
        ).toEqual([]);
      }
      const unavailable = await browser.get("/indisponible");
      expect(unavailable.status).toBe(200);
      expect(unavailable.html).toContain(
        "Nous ne pouvons pas vérifier votre connexion.",
      );
      expect(browser.header()).toBe(cookiesBefore);
    } finally {
      execFileSync("docker", ["start", auth], { stdio: "ignore" });
      let attempts = 0;
      while ((await health()) !== 200) {
        if (++attempts > 120) throw new Error("Auth did not come back");
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    }

    const app = await browser.get("/app");
    expect(app.status).toBe(200);
    expect(app.html).toContain("Chargement de l’agenda");
  });

  it("explains a failed confirmation link on /login", async () => {
    const page = await new Browser().get("/login?error=auth_callback_failed");
    expect(page.status).toBe(200);
    expect(page.html).toContain("Lien expiré ou déjà utilisé");
  });
});
