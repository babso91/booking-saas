import { afterEach, expect, it, vi } from "vitest";

import { openSession, type Pro } from "./stripe-form";

const pro: Pro = {
  name: "Studio Mila",
  email: "pro@example.com",
  kind: "individual",
};
const opened = { opened: true, ready: false, needs: [], clientSecret: "cs" };
const closed = { opened: false, ready: false, needs: [] };
afterEach(() => vi.unstubAllGlobals());

it("the first time, tells Stripe who it is, and our server only the token", async () => {
  const http = vi.fn(async () => Response.json({ id: "accttok_1" }));
  vi.stubGlobal("fetch", http);
  const ask = vi
    .fn()
    .mockResolvedValueOnce({ ok: true, data: closed })
    .mockResolvedValueOnce({ ok: true, data: opened });
  expect(await openSession("pk_test_1", pro, ask)).toEqual({
    ok: true,
    data: { clientSecret: "cs", owing: false },
  });
  const [url, init] = http.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe("https://api.stripe.com/v2/core/account_tokens");
  expect(JSON.parse(init.body as string)).toEqual({
    contact_email: "pro@example.com",
    display_name: "Studio Mila",
    identity: { entity_type: "individual" },
  });
  expect(ask.mock.calls).toEqual([
    [{ form: true }],
    [{ accountToken: "accttok_1", form: true }],
  ]);
});

it("an account already there never makes a second one", async () => {
  const http = vi.fn();
  vi.stubGlobal("fetch", http);
  const ask = vi
    .fn()
    .mockResolvedValue({ ok: true, data: { ...opened, owing: true } });
  expect(await openSession("pk_test_1", pro, ask)).toEqual({
    ok: true,
    data: { clientSecret: "cs", owing: true },
  });
  expect(http).not.toHaveBeenCalled();
  expect(ask).toHaveBeenCalledOnce();
});

it("a token refused opens nothing", async () => {
  vi.stubGlobal("fetch", async () => Response.json({}, { status: 400 }));
  const ask = vi.fn().mockResolvedValue({ ok: true, data: closed });
  expect(await openSession("pk_test_1", pro, ask)).toEqual({
    ok: false,
    error: { code: "booking_unavailable" },
  });
  expect(ask).toHaveBeenCalledOnce();
});
