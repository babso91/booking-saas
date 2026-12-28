import { randomUUID } from "node:crypto";

import { afterEach, beforeEach, expect, inject, it, vi } from "vitest";

import {
  anonClient,
  bookingClient,
  createProfessional,
  db,
  randomIp,
} from "./support/fixtures";

// The pause after wrong passwords (docs/AUTH_ONBOARDING_CONTRACT.md).

const request = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({
  headers: async () => request.headers,
  cookies: async () => ({ getAll: () => [], set: () => undefined }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

import { signInWithPassword } from "@/features/auth/data/credentials";
import { withSignInPause } from "@/features/auth/data/sign-in-pause";
import { AppException } from "@/lib/errors";

type Rpc = { data: unknown; error: { message: string } | null };
const call = (client: unknown, fn: string, args: object) =>
  (client as { rpc: (f: string, a: object) => Promise<Rpc> }).rpc(fn, args);
const begin = async (email: string, ip: string) => {
  const { data, error } = await call(bookingClient(), "sign_in_begin", {
    p_email: email,
    p_client_ip: ip,
  });
  if (error) throw new Error(error.message);
  return data as number;
};
/** The pause is over: the row's clock goes back, its count stays. */
const passes = (interval: string) =>
  db.query(
    "update private.sign_in_pauses set last_at = last_at - $1::interval, paused_until = paused_until - $1::interval",
    [interval],
  );
const someone = () => `pause-${randomUUID().slice(0, 8)}@pro.test`;

let ip: string;
beforeEach(async () => {
  await db.query("delete from private.sign_in_pauses");
  ip = randomIp();
  vi.stubEnv("BOOKING_TRUSTED_INGRESS", "proxy");
  vi.stubEnv(
    "BOOKING_PROXY_SECRET",
    "integration-proxy-secret-0123456789abcdef",
  );
  const env = inject("supabase");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "http://localhost:3000");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", env.apiUrl);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", env.anonKey);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", env.serviceRoleKey);
  request.headers = new Headers({
    "x-booking-client-ip": ip,
    "x-booking-proxy-secret": "integration-proxy-secret-0123456789abcdef",
  });
});
afterEach(() => vi.unstubAllEnvs());

it("lets five tries through, then waits longer each time, fifteen minutes at most", async () => {
  const email = someone();
  for (let i = 0; i < 5; i++) expect(await begin(email, ip)).toBe(0);
  for (const seconds of [30, 60, 120, 300, 900, 900]) {
    const wait = await begin(email.toUpperCase(), ip);
    expect(wait).toBeGreaterThan(seconds - 5);
    expect(wait).toBeLessThanOrEqual(seconds);
    // Trying during the pause does not make it longer.
    expect(await begin(email, ip)).toBeLessThanOrEqual(wait);
    await passes(`${seconds} seconds`);
    expect(await begin(email, ip)).toBe(0);
  }
  // Another place, or another account here, is not held back.
  expect(await begin(email, randomIp())).toBe(0);
  expect(await begin(someone(), ip)).toBe(0);
  // An hour later, five tries again.
  await passes("2 hours");
  for (let i = 0; i < 5; i++) expect(await begin(email, ip)).toBe(0);
  expect(await begin(email, ip)).toBeGreaterThan(0);
});

it("counts a burst of simultaneous tries one by one", async () => {
  const email = someone();
  const waits = await Promise.all(
    Array.from({ length: 20 }, () => begin(email, ip)),
  );
  expect(waits.filter((wait) => wait === 0)).toHaveLength(5);
});

it("slows one network that tries many accounts, for a minute at most", async () => {
  for (let i = 0; i < 30; i++) expect(await begin(someone(), ip)).toBe(0);
  const wait = await begin(someone(), ip);
  expect(wait).toBeGreaterThan(50);
  expect(wait).toBeLessThanOrEqual(60);
  expect(await begin(someone(), randomIp())).toBe(0);
});

it("keeps no address in clear, forgets after a day, and is the server's only", async () => {
  const email = someone();
  await begin(email, ip);
  const { rows } = await db.query<{ row: string }>(
    "select t::text as row from private.sign_in_pauses t",
  );
  expect(rows).toHaveLength(2);
  for (const { row } of rows) {
    expect(row).not.toContain(email);
    expect(row).not.toContain(ip);
  }
  await passes("25 hours");
  await begin(someone(), randomIp());
  const left = await db.query("select from private.sign_in_pauses");
  expect(left.rowCount).toBe(2);

  const { client } = await createProfessional("pause-rights");
  for (const outsider of [anonClient(), client]) {
    for (const [fn, more] of [
      ["sign_in_begin", {}],
      ["sign_in_settle", { p_proven: true }],
    ] as const) {
      const { error } = await call(outsider, fn, {
        p_email: email,
        p_client_ip: ip,
        ...more,
      });
      expect(error?.message).toMatch(/permission denied/);
    }
  }
});

it("answers the same for an unknown account, and a good password starts afresh", async () => {
  const owner = await createProfessional("pause");
  const { rows } = await db.query<{ email: string }>(
    "select email from auth.users where id = $1",
    [owner.userId],
  );
  const wrong = (email: string) =>
    withSignInPause(email, () =>
      signInWithPassword(anonClient() as never, {
        email,
        password: "certainement-pas-le-bon",
      }),
    ).then(
      () => null,
      (error: AppException) => error.toAppError(),
    );
  for (const email of [rows[0]!.email, someone()]) {
    for (let i = 0; i < 5; i++)
      expect(await wrong(email)).toMatchObject({ code: "invalid_credentials" });
    const refused = await wrong(email);
    expect(refused).toMatchObject({ code: "rate_limited" });
    expect(refused!.retryAfterSeconds).toBeGreaterThan(20);
  }
  await passes("1 minute");
  await withSignInPause(rows[0]!.email, async () => undefined);
  for (let i = 0; i < 5; i++)
    expect(await wrong(rows[0]!.email)).toMatchObject({
      code: "invalid_credentials",
    });
});

it("does not count what Auth could not check, nor good sign-ins", async () => {
  const email = someone();
  const outage = () =>
    withSignInPause(email, async () => {
      throw new AppException("internal");
    }).catch((error: AppException) => error.code);
  for (let i = 0; i < 8; i++) expect(await outage()).toBe("internal");
  const { rows } = await db.query(
    "select failures, paused_until from private.sign_in_pauses",
  );
  expect(rows).toEqual([
    { failures: 0, paused_until: null },
    { failures: 0, paused_until: null },
  ]);
  for (let i = 0; i < 40; i++)
    await withSignInPause(someone(), async () => undefined);
  expect(await begin(someone(), ip)).toBe(0);
});

it("never shuts the door when the caller's address cannot be proven", async () => {
  request.headers = new Headers();
  const silent = vi.spyOn(console, "error").mockReturnValue(undefined);
  const check = vi.fn(async () => undefined);
  await withSignInPause(someone(), check);
  expect(check).toHaveBeenCalledOnce();
  silent.mockRestore();
});
