import { createClient } from "@supabase/supabase-js";
import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";

import { createProfessional, db, env } from "./support/fixtures";

// « Mot de passe oublié » (docs/AUTH_ONBOARDING_CONTRACT.md), with the real
// Auth server and its real emails.

const state = vi.hoisted(() => ({ jar: new Map<string, string>() }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    getAll: () => [...state.jar].map(([name, value]) => ({ name, value })),
    get: (name: string) =>
      state.jar.has(name) ? { name, value: state.jar.get(name)! } : undefined,
    set: (name: string, value: string, options?: { maxAge?: number }) => {
      if (!value || options?.maxAge === 0) state.jar.delete(name);
      else state.jar.set(name, value);
    },
    delete: (name: string) => void state.jar.delete(name),
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

import { GET as authCallback } from "@/app/auth/callback/route";
import {
  requestPasswordResetAction,
  resetPasswordAction,
} from "@/features/auth/actions/auth";
import { canResetPassword } from "@/features/auth/data/password-reset";

const MAILPIT_URL = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";
const NEW_PASSWORD = "un-nouveau-mot-de-passe";
const OTHER_PASSWORD = "encore-un-autre-mot-de-passe";
const newDevice = () => {
  state.jar = new Map();
};

beforeEach(() => {
  process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";
  process.env.NEXT_PUBLIC_SUPABASE_URL = env.apiUrl;
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = env.anonKey;
  process.env.SUPABASE_SERVICE_ROLE_KEY = env.serviceRoleKey;
  newDevice();
});

const plain = () =>
  createClient(env.apiUrl, env.anonKey, { auth: { persistSession: false } });
const admin = createClient(env.apiUrl, env.serviceRoleKey, {
  auth: { persistSession: false },
});
const signIn = async (email: string, password: string) =>
  (await plain().auth.signInWithPassword({ email, password })).error?.code ??
  "ok";
async function account() {
  const { userId, client } = await createProfessional("reset");
  const { rows } = await db.query<{ email: string }>(
    "select email from auth.users where id = $1",
    [userId],
  );
  return { userId, client, email: rows[0]!.email };
}
const sessions = async (userId: string) =>
  (await db.query("select from auth.sessions where user_id = $1", [userId]))
    .rowCount;

async function lastEmail(email: string) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const list = (await (
      await fetch(
        `${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`,
      )
    ).json()) as { messages?: { ID: string; Subject: string }[] };
    const found = list.messages?.find((m) => /mot de passe/i.test(m.Subject));
    if (found) {
      const message = (await (
        await fetch(`${MAILPIT_URL}/api/v1/message/${found.ID}`)
      ).json()) as { HTML: string };
      return message.HTML.replace(/&amp;/g, "&");
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("no email");
}
/** A token as the email carries it, without sending one. */
async function tokenFor(email: string) {
  const { data, error } = await admin.auth.admin.generateLink({
    type: "recovery",
    email,
  });
  if (error) throw error;
  return data.properties.hashed_token;
}
const codeOf = (result: { ok: boolean; error?: { code: string } }) =>
  result.ok ? "ok" : result.error!.code;

it("asked on one device, opened on another: the new password works, the old one and the other sessions do not", async () => {
  const { userId, email } = await account();
  await requestPasswordResetAction({ email: ` ${email.toUpperCase()} ` });
  const html = await lastEmail(email);
  const link =
    /http:\/\/localhost:3000\/nouveau-mot-de-passe#token_hash=([^"\s]+)"/.exec(
      html,
    );
  expect(link).not.toBeNull();
  expect(html).not.toContain("/verify");
  expect(await sessions(userId)).toBeGreaterThan(0);

  newDevice();
  const tokenHash = link![1]!;
  // Too short: said before the link is used up.
  expect(
    codeOf(await resetPasswordAction({ password: "court", tokenHash })),
  ).toBe("validation_error");
  expect(
    await resetPasswordAction({ password: NEW_PASSWORD, tokenHash }),
  ).toMatchObject({ ok: true, data: { next: "/onboarding" } });
  expect(await sessions(userId)).toBe(1);
  expect(await signIn(email, NEW_PASSWORD)).toBe("ok");

  // Used once: worthless anywhere else.
  newDevice();
  expect(
    codeOf(await resetPasswordAction({ password: OTHER_PASSWORD, tokenHash })),
  ).toBe("reset_link_invalid");
  expect(await signIn(email, NEW_PASSWORD)).toBe("ok");
});

it("sent again after a failure, the same link goes on in this browser, for its own account only", async () => {
  const first = await account();
  const second = await account();
  const used = await tokenFor(first.email);
  expect(
    codeOf(
      await resetPasswordAction({ password: NEW_PASSWORD, tokenHash: used }),
    ),
  ).toBe("ok");
  expect(
    codeOf(
      await resetPasswordAction({ password: OTHER_PASSWORD, tokenHash: used }),
    ),
  ).toBe("ok");
  expect(await signIn(first.email, OTHER_PASSWORD)).toBe("ok");

  // Another account's dead link never changes the one signed in here.
  const dead = await tokenFor(second.email);
  await tokenFor(second.email);
  expect(
    codeOf(
      await resetPasswordAction({ password: NEW_PASSWORD, tokenHash: dead }),
    ),
  ).toBe("reset_link_invalid");
  expect(await signIn(first.email, OTHER_PASSWORD)).toBe("ok");
});

it("refuses a session that no recent link opened", async () => {
  const { userId, email } = await account();
  expect(await canResetPassword()).toBe(false);
  expect(codeOf(await resetPasswordAction({ password: NEW_PASSWORD }))).toBe(
    "reset_link_invalid",
  );
  const tokenHash = await tokenFor(email);
  await resetPasswordAction({ password: NEW_PASSWORD, tokenHash });
  expect(await canResetPassword()).toBe(true);

  // Signed in with a password: not a proof of the mailbox.
  const { createServerSupabaseClient } = await import("@/lib/supabase/server");
  newDevice();
  await (
    await createServerSupabaseClient()
  ).auth.signInWithPassword({ email, password: NEW_PASSWORD });
  expect(await canResetPassword()).toBe(false);
  expect(codeOf(await resetPasswordAction({ password: OTHER_PASSWORD }))).toBe(
    "reset_link_invalid",
  );

  // A link used more than an hour ago.
  newDevice();
  const late = await tokenFor(email);
  await resetPasswordAction({ password: NEW_PASSWORD, tokenHash: late });
  vi.useFakeTimers({
    now: Date.now() + 61 * 60_000,
    toFake: ["Date"],
  });
  try {
    expect(
      codeOf(
        await resetPasswordAction({
          password: OTHER_PASSWORD,
          tokenHash: late,
        }),
      ),
    ).not.toBe("ok");
  } finally {
    vi.useRealTimers();
  }
  expect(await signIn(email, NEW_PASSWORD)).toBe("ok");
  expect(await sessions(userId)).toBeGreaterThan(0);
});

it("with the former email, the link comes through the callback, on the device that asked", async () => {
  const { email } = await account();
  // The former template used Auth's own link: rebuilt from the token.
  await requestPasswordResetAction({ email });
  const tokenHash = /#token_hash=([^"\s]+)"/.exec(await lastEmail(email))![1]!;
  const verify = new URL(`${env.apiUrl}/auth/v1/verify`);
  verify.searchParams.set("token", tokenHash);
  verify.searchParams.set("type", "recovery");
  verify.searchParams.set(
    "redirect_to",
    "http://localhost:3000/auth/callback?next=%2Fnouveau-mot-de-passe",
  );
  const verified = await fetch(verify, { redirect: "manual" });
  const landing = await authCallback(
    new NextRequest(verified.headers.get("location")!),
  );
  expect(new URL(landing.headers.get("location")!).pathname).toBe(
    "/nouveau-mot-de-passe",
  );
  expect(await canResetPassword()).toBe(true);
  expect(codeOf(await resetPasswordAction({ password: NEW_PASSWORD }))).toBe(
    "ok",
  );
  expect(await signIn(email, NEW_PASSWORD)).toBe("ok");
});

it("answers the same, as slowly, for no account and for an email just sent", async () => {
  const silent = vi.spyOn(console, "error").mockReturnValue(undefined);
  const { email } = await account();
  const answers = [];
  for (const address of [email, email, "personne-ici@pro.test"]) {
    const start = performance.now();
    answers.push(await requestPasswordResetAction({ email: address }));
    expect(performance.now() - start).toBeGreaterThan(1990);
  }
  expect(answers).toEqual(
    Array(3).fill({ ok: true, data: { status: "sent" } }),
  );
  expect(JSON.stringify(silent.mock.calls)).not.toContain(email);
  silent.mockRestore();
});
