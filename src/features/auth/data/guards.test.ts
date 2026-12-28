import { expect, it, vi } from "vitest";

import { redirectAuthenticatedUser } from "./guards";

const { request, redirect } = vi.hoisted(() => ({
  request: { headers: new Headers() },
  redirect: vi.fn(),
}));
vi.mock("next/headers", () => ({ headers: async () => request.headers }));
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => ({}),
}));
vi.mock("./session", async (original) => ({
  ...(await original<typeof import("./session")>()),
  getSessionState: async () => ({ status: "ready" }),
}));

it("sends a signed-in visitor onwards, but not in the answer to her sign-in", async () => {
  request.headers = new Headers({ "next-action": "id" });
  await redirectAuthenticatedUser();
  expect(redirect).not.toHaveBeenCalled();

  request.headers = new Headers();
  await redirectAuthenticatedUser();
  expect(redirect).toHaveBeenCalledWith("/app");
});
